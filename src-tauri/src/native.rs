//! Content-addressed Windows runtimes. Only the bundled catalog and verified
//! component signatures may supply package metadata. The download host is fixed.
pub(crate) mod components;
pub(crate) mod maintenance;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::Duration,
};
use tauri::{AppHandle, Emitter};

const HOST: &str = "https://sftranslator-updates.nskbr.workers.dev/sftranslator/desktop/native";
const INDEX: &str = include_str!("../native.json");
static TASK: Mutex<Option<(String, bool)>> = Mutex::new(None);
#[derive(Deserialize)]
struct Catalog {
    packages: HashMap<String, Package>,
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub(crate) struct Package {
    sha256: String,
    tree: String,
    size: u64,
    unpacked: u64,
    files: usize,
}
#[derive(Serialize)]
pub struct Missing {
    registered: bool,
    names: Vec<&'static str>,
    size: u64,
}
fn packages() -> &'static HashMap<String, Package> {
    static C: OnceLock<Catalog> = OnceLock::new();
    &C.get_or_init(|| serde_json::from_str(INDEX).expect("Catálogo nativo inválido"))
        .packages
}
fn dependencies(engine: &str) -> Result<&'static [&'static str], String> {
    match engine {
        "Unity" | "Godot" | "RPG Maker" => Ok(&["minisbd", "argos"]),
        "Ren'Py" => Ok(&["minisbd", "renpy"]),
        "Unreal" => Ok(&["minisbd", "argos", "ue4ss"]),
        _ => Err("Motor não reconhecido.".into()),
    }
}
fn title(id: &str) -> &'static str {
    match id {
        "argos" => "Argos + OCR",
        "renpy" => "LibreTranslate",
        "ue4ss" => "UE4SS",
        _ => "MiniSBD",
    }
}
pub fn folder(root: &Path, id: &str) -> PathBuf {
    root.join(components::current(root, id).package.sha256)
}
fn complete(path: &Path, id: &str) -> bool {
    let required: &[&str] = match id {
        "argos" => &["unity/lt.exe", "unity/_internal"],
        "renpy" => &[
            "renpy/lt.exe",
            "renpy/_internal",
            "renpy/game/uat_hook.rpy",
            "renpy/uat/uat_hook.py",
        ],
        "minisbd" => &["minisbd/en.onnx"],
        "ue4ss" => {
            return ["unreal", "unreal-59", "unreal-legacy"].iter().all(|d| {
                [
                    "version.txt",
                    "dwmapi.dll",
                    "ue4ss/UE4SS.dll",
                    "ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua",
                ]
                .iter()
                .all(|f| path.join(d).join(f).is_file())
            })
        }
        _ => return false,
    };
    required.iter().all(|f| path.join(f).exists())
}
fn ready(root: &Path, id: &str, p: &Package) -> bool {
    let dir = root.join(&p.sha256);
    fs::read_to_string(dir.join(".ready")).is_ok_and(|v| v == p.sha256) && complete(&dir, id)
}
pub fn missing(root: &Path, engine: &str) -> Result<Option<Missing>, String> {
    let mut result = Missing {
        registered: maintenance::registration(root, engine).is_file(),
        size: 0,
        names: vec![],
    };
    for &id in dependencies(engine)? {
        let p = components::for_install(root, id).package;
        if !ready(root, id, &p) {
            result.size += p.size;
            result.names.push(title(id));
        }
    }
    if let Some(bytes) = crate::engine_modules::pending_script(engine) {
        result.size += bytes;
        result.names.push(if engine == "Godot" { "Scripts Godot" } else { "Plugin RPG Maker" });
    }
    Ok((result.size > 0 || !result.registered).then_some(result))
}
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn cancelled() -> bool {
    TASK.lock().unwrap().as_ref().is_some_and(|(_, stop)| *stop)
}
fn extract(file: File, stage: &Path, id: &str, p: &Package) -> Result<(), String> {
    let mut zip = zip::ZipArchive::new(file).map_err(err)?;
    if zip.len() != p.files || p.files > 50000 || p.unpacked > 2147483648 {
        return Err("Estrutura de pacote inválida.".into());
    }
    let mut left = p.unpacked;
    for i in 0..zip.len() {
        if cancelled() {
            return Err("Download cancelado.".into());
        }
        let mut f = zip.by_index(i).map_err(err)?;
        let first = f.name().split('/').next().unwrap_or("");
        let allowed = match id {
            "argos" => first == "unity",
            "ue4ss" => matches!(first, "unreal" | "unreal-59" | "unreal-legacy"),
            _ => first == id,
        };
        if !allowed
            || !f.is_file()
            || f.is_symlink()
            || f.name().contains([':', '\\'])
            || f.name()
                .split('/')
                .any(|s| s.is_empty() || s == "." || s == ".." || s.ends_with(['.', ' ']))
            || f.size() > left
        {
            return Err("Entrada de pacote inválida.".into());
        }
        let path = stage.join(f.enclosed_name().ok_or("Caminho inválido.")?);
        fs::create_dir_all(path.parent().unwrap()).map_err(err)?;
        let mut target = File::create_new(path).map_err(err)?;
        let n = f.size();
        if std::io::copy(&mut f.by_ref().take(n + 1), &mut target).map_err(err)? != n {
            return Err("Arquivo incompleto.".into());
        }
        left -= n;
    }
    if left != 0 || !complete(stage, id) {
        return Err("Pacote incompleto.".into());
    }
    fs::write(stage.join(".ready"), p.sha256.as_bytes()).map_err(err)
}
fn fetch(
    app: &AppHandle,
    root: &Path,
    requested: &[(&str, Package)],
    task_id: &str,
    repair: bool,
) -> Result<(), String> {
    let mut pending = Vec::new();
    let mut total = 0;
    for (id, p) in requested {
        let id = *id;
        if !ready(root, id, p)
            || (repair && maintenance::inventory(&root.join(&p.sha256), true)?.1 != p.tree)
        {
            total += p.size;
            pending.push((id, p));
        }
    }
    if total == 0 {
        return Ok(());
    }
    fs::create_dir_all(root).map_err(err)?;
    let client = reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(1800))
        .build()
        .map_err(err)?;
    let mut done = 0u64;
    let mut last = None;
    for (id, p) in pending {
        if cancelled() {
            return Err("Download cancelado.".into());
        }
        let tmp = root.join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&tmp).map_err(err)?;
        let result = (|| -> Result<(), String> {
            let path = tmp.join("package.zip");
            let mut output = File::create_new(&path).map_err(err)?;
            let mut response = client
                .get(format!("{HOST}/{}.zip", p.sha256))
                .send()
                .map_err(err)?
                .error_for_status()
                .map_err(err)?;
            let mut hash = Sha256::new();
            let mut buf = vec![0; 128 * 1024];
            let mut size = 0;
            loop {
                if cancelled() {
                    return Err("Download cancelado.".into());
                }
                let n = response.read(&mut buf).map_err(err)?;
                if n == 0 {
                    break;
                }
                size += n as u64;
                if size > p.size {
                    return Err("Download excedeu o tamanho previsto.".into());
                }
                hash.update(&buf[..n]);
                output.write_all(&buf[..n]).map_err(err)?;
                let progress = ((done + size) * 100 / total).min(99);
                if last != Some(progress) {
                    let _ = app.emit(
                        "native-progress",
                        serde_json::json!({"taskId":task_id,"progress":progress,"name":title(id)}),
                    );
                    last = Some(progress);
                }
            }
            drop(output);
            if size != p.size || format!("{:x}", hash.finalize()) != p.sha256 {
                return Err("Falha de integridade no pacote.".into());
            }
            let stage = tmp.join("content");
            fs::create_dir(&stage).map_err(err)?;
            extract(File::open(path).map_err(err)?, &stage, id, p)?;
            if maintenance::inventory(&stage, true)?.1 != p.tree {
                return Err("Conteúdo extraído inválido.".into());
            }
            if cancelled() {
                return Err("Download cancelado.".into());
            }
            let target = root.join(&p.sha256);
            let old = tmp.join("incomplete");
            let _guard = crate::library::DB.lock().unwrap();
            if target.exists() {
                if crate::session::game_is_running() {
                    return Err("Encerre as sessões para reparar o pacote.".into());
                }
                fs::rename(&target, &old).map_err(err)?;
            }
            if let Err(e) = fs::rename(stage, &target) {
                if old.exists() {
                    fs::rename(old, target).map_err(err)?;
                }
                return Err(err(e));
            }
            Ok(())
        })();
        let _ = fs::remove_dir_all(&tmp);
        result.map_err(|e| format!("{}: {e}", title(id)))?;
        done += p.size;
    }
    Ok(())
}
#[tauri::command]
pub fn cancel_native(task_id: String) -> bool {
    if let Some((id, stop)) = TASK.lock().unwrap().as_mut() {
        if *id == task_id {
            *stop = true;
            return true;
        }
    }
    false
}
#[tauri::command]
pub async fn install_native(
    app: AppHandle,
    engine: String,
    task_id: String,
    repair: Option<bool>,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = crate::runtime_directory(&app)?;
        {
            let mut task = TASK.lock().unwrap();
            if task.is_some() {
                return Err("Aguarde o download dos componentes em andamento.".into());
            }
            *task = Some((task_id.clone(), false));
        }
        let result = (|| -> Result<(), String> {
            let repair = repair.unwrap_or(false);
            if repair && crate::session::game_is_running() {
                return Err("Encerre as sessões antes de reparar.".into());
            }
            let releases: Vec<_> = dependencies(&engine)?.iter()
                .map(|&id| (id, if repair { components::current(&root,id) } else { components::for_install(&root,id) })).collect();
            let requested: Vec<_> = releases.iter().map(|(id,r)| (*id,r.package.clone())).collect();
            fetch(&app, &root, &requested, &task_id, repair)?;
            if cancelled() {
                return Ok(());
            }
            for (_, release) in &releases {
                components::activate(&root,release)?;
            }
            if repair || crate::engine_modules::pending_script(&engine).is_some() {
                let _job = crate::engine_modules::JOB
                    .try_lock()
                    .map_err(|_| "Aguarde a operação em andamento.")?;
                crate::engine_modules::ensure_script(&engine, repair)?;
            }
            fs::create_dir_all(root.join("registered")).map_err(err)?;
            fs::write(maintenance::registration(&root, &engine), b"").map_err(err)?;
            Ok(())
        })();
        let stopped = TASK.lock().unwrap().take().is_some_and(|(_, stop)| stop);
        if stopped {
            Ok(false)
        } else {
            result.map(|_| true)
        }
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_dependencies() {
        for engine in ["Godot", "RPG Maker", "Unity"] {
            assert_eq!(dependencies(engine).unwrap(), ["minisbd", "argos"]);
        }
        assert_eq!(
            dependencies("Unreal").unwrap(),
            ["minisbd", "argos", "ue4ss"]
        );
        assert_eq!(dependencies("Ren'Py").unwrap(), ["minisbd", "renpy"]);
        assert!(dependencies("other").is_err());
    }
    #[test]
    fn clean_install_counts_selected_packages_and_reuses_ready_dependencies() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        // Count the same releases a new installation will download, including signed updates.
        let argos = components::for_install(&root, "argos").package;
        let sbd = components::for_install(&root, "minisbd").package;
        let pending = missing(&root, "Unity").unwrap().unwrap();
        assert_eq!(pending.size, argos.size + sbd.size);
        let dir = folder(&root, "minisbd");
        assert_eq!(dir, root.join(&sbd.sha256));
        fs::create_dir_all(dir.join("minisbd")).unwrap();
        fs::write(dir.join("minisbd/en.onnx"), b"test").unwrap();
        fs::write(dir.join(".ready"), sbd.sha256.as_bytes()).unwrap();
        assert_eq!(missing(&root, "Unity").unwrap().unwrap().size, argos.size);
        assert_eq!(
            missing(&root, "Unreal").unwrap().unwrap().size,
            argos.size + components::for_install(&root, "ue4ss").package.size
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn activation_needs_valid_layout_and_marker() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let p = Package {
            sha256: "a".repeat(64),
            tree: String::new(),
            size: 10,
            files: 1,
            unpacked: 4,
        };
        let dir = root.join(&p.sha256);
        fs::create_dir_all(dir.join("minisbd")).unwrap();
        fs::write(dir.join("minisbd/en.onnx"), b"test").unwrap();
        assert!(!ready(&root, "minisbd", &p));
        fs::write(dir.join(".ready"), p.sha256.as_bytes()).unwrap();
        assert!(ready(&root, "minisbd", &p));
        assert!(!ready(&root, "argos", &p));
        fs::remove_dir_all(root).unwrap();
    }
}
