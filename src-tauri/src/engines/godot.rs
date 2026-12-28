use super::{EngineAdapter, EngineMatch, EngineSession};
use crate::{game_root, session::session_log, EngineHealth, Game};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    process::Command,
    sync::{atomic::AtomicBool, Arc},
};
use tauri::AppHandle;

pub(super) struct Godot;
#[cfg(any(debug_assertions, test))]
const SCRIPT3: &[u8] = include_bytes!("../../../engines/godot/translator3.gd");
#[cfg(any(debug_assertions, test))]
const SCRIPT: &[u8] = include_bytes!("../../../engines/godot/translator.gd");

fn version(exe: &Path) -> Option<String> {
    let (mut file, kind) = match File::open(exe.with_extension("pck")) {
        Ok(f) => (f, "PCK externo"),
        Err(_) => {
            let mut f = File::open(exe).ok()?;
            let end = f.seek(SeekFrom::End(-12)).ok()?;
            let mut footer = [0; 12];
            f.read_exact(&mut footer).ok()?;
            if &footer[8..] != b"GDPC" {
                return None;
            }
            let length = u64::from_le_bytes(footer[..8].try_into().ok()?);
            if length < 96 {
                return None;
            }
            f.seek(SeekFrom::Start(end.checked_sub(length)?)).ok()?;
            (f, "PCK integrado")
        }
    };
    let mut header = [0; 96];
    file.read_exact(&mut header).ok()?;
    let word = |i: usize| u32::from_le_bytes(header[i..i + 4].try_into().unwrap());
    let (major, minor, patch) = (word(8), word(12), word(16));
    if &header[..4] != b"GDPC"
        || !matches!((major, minor, word(4)), (3, 5..=6, 1) | (4, _, 2..=4))
        || minor > 99
        || patch > 999
    {
        return None;
    }
    Some(format!("{major}.{minor}.{patch} · {kind}"))
}

fn script_for(exe: &Path) -> Option<&'static str> {
    Some(if version(exe)?.starts_with("3.") {
        "godot/translator3.gd"
    } else {
        "godot/translator.gd"
    })
}

fn active_script(exe: &Path) -> Option<Vec<u8>> {
    let name = script_for(exe)?;
    if let Some(mut files) = crate::engine_modules::module("godot") {
        return files.remove(name).map(String::into_bytes);
    }
    #[cfg(debug_assertions)]
    return Some(if name.ends_with("3.gd") { SCRIPT3 } else { SCRIPT }.to_vec());
    #[cfg(not(debug_assertions))]
    None
}

fn script_path(root: &Path, script: &[u8]) -> PathBuf {
    root.join(format!("sftranslator-{:x}.gd", Sha256::digest(script)))
}
fn config(root: &Path, script: &[u8]) -> Result<String, String> {
    let path = script_path(root, script);
    let path = path
        .to_str()
        .ok_or("Caminho do jogo inválido.")?
        .replace('\\', "/");
    if path.contains(['"', '\n', '\r']) {
        return Err("Caminho do jogo inválido.".into());
    }
    Ok(format!(
        "; SFTranslator Godot\n[autoload]\nSFTranslatorGodot=\"*{path}\"\n"
    ))
}

// Only remove our own temporary configuration, even on a failed launch.
pub(crate) struct Override {
    path: PathBuf,
    contents: String,
}
impl Drop for Override {
    fn drop(&mut self) {
        if fs::read_to_string(&self.path).as_deref().ok() == Some(self.contents.as_str()) {
            let _ = fs::remove_file(&self.path);
        }
    }
}
fn install(root: &Path, contents_gd: &[u8]) -> Result<Override, String> {
    let path = root.join("override.cfg");
    let contents = config(root, contents_gd)?;
    if path.try_exists().map_err(|e| e.to_string())? {
        return Err("Já existe um override.cfg nesta pasta. A integração experimental foi cancelada para preservar a configuração do jogo.".into());
    }
    let script = script_path(root, contents_gd);
    if script.exists() {
        if fs::read(&script).map_err(|e| e.to_string())? != contents_gd {
            return Err("Script Godot alterado. Instalação cancelada.".into());
        }
    } else {
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&script)
            .and_then(|mut f| f.write_all(contents_gd))
            .map_err(|e| format!("Falha ao instalar script Godot: {e}"))?;
    }
    let mut f = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| format!("Falha ao criar override.cfg: {e}"))?;
    if let Err(e) = f.write_all(contents.as_bytes()) {
        drop(f);
        let _ = fs::remove_file(&path);
        return Err(e.to_string());
    }
    Ok(Override { path, contents })
}

pub(crate) fn configure(
    command: &mut Command,
    game: &Game,
    port: Option<u16>,
) -> Result<Override, String> {
    let port = port.ok_or("Servidor Godot indisponível.")?;
    let cache = crate::library::prepare(game)?;
    command
        .env("SFT_GODOT_PORT", port.to_string())
        .env("SFT_GODOT_FROM", &game.source_language)
        .env("SFT_GODOT_TO", &game.target_language)
        .env("SFT_GODOT_CACHE", crate::native_game_path(&cache));
    let script = active_script(&crate::native_game_path(Path::new(&game.executable_path)))
        .ok_or("Pacote Godot incompatível.")?;
    install(&game_root(game)?, &script)
}
impl EngineAdapter for Godot {
    fn name(&self) -> &'static str {
        "Godot"
    }
    fn inspect(&self, exe: &Path) -> Option<EngineMatch> {
        if !exe.extension()?.eq_ignore_ascii_case("exe")
            || exe
                .file_stem()?
                .to_string_lossy()
                .to_ascii_lowercase()
                .ends_with(".console")
        {
            return None;
        }
        Some(EngineMatch {
            runtime: Some(version(exe)?),
            architecture: Some(crate::pe_architecture(exe)?),
        })
    }
    fn integration_state(&self, g: &Game) -> (bool, String) {
        let ready = active_script(&crate::native_game_path(Path::new(&g.executable_path)))
            .is_some_and(|script| {
                game_root(g).is_ok_and(|root| {
                    fs::read(script_path(&root, &script)).is_ok_and(|data| data == script)
                })
            });
        (
            ready,
            "Godot · integração ativa apenas durante a sessão.".into(),
        )
    }
    fn cache_directory(&self, g: &Game) -> Result<PathBuf, String> {
        crate::library::directory(g)
    }
    fn runtime_ready(&self, r: &Path) -> bool {
        crate::native::folder(r,"argos").join("unity/lt.exe").is_file()
    }
    fn health(&self, r: Option<&Path>, models: bool) -> EngineHealth {
        EngineHealth {
            native: None,
            engine: self.name().into(),
            source_found: cfg!(debug_assertions) || crate::engine_modules::module("godot").is_some(),
            runtime_found: r.is_some_and(|p| self.runtime_ready(p)),
            model_found: models,
            development: false,
            details: "Godot 3.5, 3.6 e 4 · PCK externo ou integrado. Use apenas em jogos offline compatíveis.".into(),
        }
    }
    fn start_session(
        &self,
        app: &AppHandle,
        g: &Game,
        r: &Path,
        _stop: Arc<AtomicBool>,
    ) -> Result<EngineSession, String> {
        let found = self
            .inspect(&crate::native_game_path(Path::new(&g.executable_path)))
            .ok_or("Pacote Godot não encontrado ou incompatível.")?;
        session_log(
            app,
            "system",
            format!(
                "Godot {} · tradução com Argos local.",
                found.runtime.unwrap_or_default()
            ),
        );
        let (server, port) = super::argos::start(app, g, r, "godot")?;
        Ok(EngineSession {
            server: Some(server),
            port: Some(port),
            log_tail: None,
            marker: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn packages_and_config() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("Game.exe");
        let mut header = [0u8; 96];
        header[..4].copy_from_slice(b"GDPC");
        header[4] = 3;
        header[8] = 4;
        header[12] = 6;
        header[16] = 2;
        let mut bin = b"MZ".to_vec();
        bin.extend(header);
        bin.extend(96u64.to_le_bytes());
        bin.extend(b"GDPC");
        fs::write(&exe, bin).unwrap();
        assert_eq!(version(&exe).unwrap(), "4.6.2 · PCK integrado");
        header[12] = 7;
        fs::write(exe.with_extension("pck"), header).unwrap();
        assert_eq!(version(&exe).unwrap(), "4.7.2 · PCK externo");
        assert_eq!(script_for(&exe), Some("godot/translator.gd"));
        header[4] = 1;
        header[8] = 3;
        header[12] = 5;
        fs::write(exe.with_extension("pck"), header).unwrap();
        assert_eq!(version(&exe).unwrap(), "3.5.2 · PCK externo");
        assert_eq!(script_for(&exe), Some("godot/translator3.gd"));
        drop(install(&dir, SCRIPT3).unwrap());
        assert_eq!(fs::read(script_path(&dir, SCRIPT3)).unwrap(), SCRIPT3);
        header[12] = 4;
        fs::write(exe.with_extension("pck"), header).unwrap();
        assert!(version(&exe).is_none());
        fs::write(exe.with_extension("pck"), b"GDPC").unwrap();
        assert!(version(&exe).is_none());
        let cfg = dir.join("override.cfg");
        drop(install(&dir, SCRIPT).unwrap());
        assert!(!cfg.exists());
        let guard = install(&dir, SCRIPT).unwrap();
        fs::write(&cfg, "user").unwrap();
        drop(guard);
        assert!(install(&dir, SCRIPT).is_err());
        assert_eq!(fs::read_to_string(cfg).unwrap(), "user");
        fs::remove_dir_all(dir).unwrap();
    }
}
