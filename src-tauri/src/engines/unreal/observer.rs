use std::{
    fs::{self, OpenOptions},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, Ordering}, Arc},
    thread,
    time::Duration,
};

use tauri::{AppHandle, Manager};

use crate::{native_game_path, session::session_log, Game};
use super::{bridge, detect};

const MARKER: &str = ".sftranslator-observer";
const VERSION: &str = "ue4ss-v4.0.0";
const LEGACY: &str = "ue4ss-v3.0.1-1147-g919ffaca";

const UE59: &str = "ue4ss-v4.0.0-83-gbe802251";

fn package(version: &str) -> &'static str {
    match version { LEGACY => "unreal-legacy", UE59 => "unreal-59", _ => "unreal" }
}

// UE embeds the release branch in the UTF-16 Windows version resource.
fn is_ue59(path: &Path) -> bool {
    let Ok(mut file) = fs::File::open(path) else { return false };
    let Ok(meta) = file.metadata() else { return false };
    if file.seek(SeekFrom::Start(meta.len().saturating_sub(8 * 1024 * 1024))).is_err() { return false; }
    let mut data = Vec::new();
    let needle: Vec<u8> = "++UE5+Release-5.9-".encode_utf16().flat_map(u16::to_le_bytes).collect();
    file.take(8 * 1024 * 1024).read_to_end(&mut data).is_ok()
        && data.windows(needle.len()).any(|part| part == needle)
}

const FILES: [&str; 6] = ["dwmapi.dll", "ue4ss/UE4SS.dll", "ue4ss/UE4SS-settings.ini",
        "ue4ss/LICENSE", "ue4ss/Mods/mods.txt", "ue4ss/Mods/mods.json"];

pub(super) fn ready(runtimes:&Path)->bool {
    FILES.iter().chain(std::iter::once(&"ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua"))
        .all(|file|runtimes.join("unreal").join(file).is_file())
}

pub(super) fn installed(project: &Path) -> bool {
    let bin = project.join("Binaries/Win64");
    bin.join(MARKER).is_file()
        && bin.join("ue4ss/UE4SS.dll").is_file()
        && bin.join("ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua").is_file()
}

fn install(selected: &Path, runtimes: &Path, log_path: &Path, bridge_path: &Path, translate: bool, en_pb: bool) -> Result<PathBuf, String> {
    let executable = native_game_path(selected);
    let project = detect::packaged_root(&executable).ok_or("Pacote Unreal não encontrado.")?;
    let project_name = project.file_name().and_then(|name| name.to_str()).unwrap_or("");
    let shipping = detect::shipping(&executable).ok_or("Pacote Unreal incompatível com a tradução UMG.")?;
    let bin = project.join("Binaries/Win64");
    if !bin.join(format!("{project_name}-Win64-Shipping.exe")).is_file() {
        return Err(format!("Binário Shipping do {project_name} não encontrado."));
    }
    let marker = bin.join(MARKER);
    let expected = if marker.exists() {
        match fs::read_to_string(&marker).map_err(|e| e.to_string())?.as_str() {
            LEGACY => LEGACY,
            VERSION => VERSION,
            UE59 => UE59,
            _ => return Err("Integração Unreal desconhecida. Instalação preservada.".into()),
        }
    } else if bin.join(".sftranslator-use-legacy").is_file() {
        LEGACY
    } else if is_ue59(&shipping) {
        UE59
    } else { VERSION };
    let source = runtimes.join(package(expected));
    if fs::read_to_string(source.join("version.txt")).as_deref().ok() != Some(expected) {
        return Err("Pacote Unreal incompleto ou desatualizado. Execute scripts/stage-unreal-observer.py.".into());
    }
    let files = FILES;
    for relative in files.iter().chain(std::iter::once(&"ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua")) {
        if !source.join(relative).is_file() {
            return Err(format!("Observador Unreal ausente no aplicativo: {relative}. Execute npm run runtimes antes do build."));
        }
    }
    if !marker.is_file() && (bin.join("dwmapi.dll").exists() || bin.join("ue4ss").exists()) {
        return Err("Já existe dwmapi.dll ou ue4ss no jogo. O SFTranslator não vai sobrescrever outra instalação.".into());
    }
    let template = crate::engine_modules::module("unreal")
        .and_then(|mut files|files.remove("unreal/observer.lua"))
        .map(Ok).unwrap_or_else(||fs::read_to_string(source.join("ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua")))
        .map_err(|error| error.to_string())?;
    if template.matches("OBSERVER_LOG_PATH").count() != 1
        || template.matches("OBSERVER_BRIDGE_PATH").count() != 1
        || template.matches("OBSERVER_TRANSLATE_ENABLED").count() != 1
        || template.matches("OBSERVER_PROFILE").count() != 1 {
        return Err("Template do observador Unreal inválido.".into());
    }
    let lua_path = serde_json::to_string(&log_path.to_string_lossy().to_string())
        .map_err(|error| error.to_string())?;
    let lua_bridge = serde_json::to_string(&bridge_path.to_string_lossy().to_string())
        .map_err(|error| error.to_string())?;
    let proxy = bin.join("dwmapi.dll");
    if proxy.exists() && fs::read(&proxy).map_err(|e|e.to_string())? != fs::read(source.join("dwmapi.dll")).map_err(|e|e.to_string())? {
        return Err("O carregador do jogo foi alterado. Instalação preservada.".into());
    }
    // Mark ownership before copying so a failed installation can be retried safely.
    fs::write(&marker, expected).map_err(|error| error.to_string())?;
    for relative in &files[1..] {
        let destination = bin.join(relative);
        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        fs::copy(source.join(relative), &destination)
            .map_err(|error| format!("Falha ao instalar {}: {error}", destination.display()))?;
    }
    let script_path = bin.join("ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua");
    if let Some(parent) = script_path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    fs::write(script_path, template.replace("OBSERVER_EN_PB", if en_pb { "true" } else { "false" }).replace("OBSERVER_LOG_PATH", &lua_path)
        .replace("OBSERVER_BRIDGE_PATH", &lua_bridge)
        .replace("OBSERVER_TRANSLATE_ENABLED", if translate { "true" } else { "false" })
        .replace("OBSERVER_PROFILE", match project_name { "WomanSimulator" => r#""woman""#, "CatIslandPetrichor" => r#""cat""#, _ => r#""generic""# }))
        .map_err(|error| error.to_string())?;
    // Activate last. If setup fails, never leave a partial loader active.
    if !proxy.exists() {
        let mut dest = OpenOptions::new().create_new(true).write(true).open(&proxy).map_err(|e|e.to_string())?;
        if let Err(e) = fs::File::open(source.join("dwmapi.dll")).and_then(|mut src| std::io::copy(&mut src,&mut dest)) {
            drop(dest);
            fs::remove_file(&proxy).ok();
            return Err(e.to_string());
        }
    }
    Ok(project)
}

fn tail(app: AppHandle, path: PathBuf, stop: Arc<AtomicBool>, translate: bool) -> thread::JoinHandle<()> {
    crate::session::spawn_worker(move || {
        let mut offset = 0;
        let mut remainder = Vec::new();
        let mut captured = 0;
        let mut ready = false;
        let (mut applied, mut intercepted, mut errors) = (0,0,0);
        loop {
            if let Ok(mut file) = OpenOptions::new().read(true).open(&path) {
                if file.metadata().is_ok_and(|meta| meta.len() < offset) {
                    offset = 0;
                    remainder.clear();
                }
                if file.seek(SeekFrom::Start(offset)).is_ok() {
                    let mut bytes = Vec::new();
                    if file.read_to_end(&mut bytes).is_ok() {
                        offset += bytes.len() as u64;
                        remainder.extend(bytes);
                        while let Some(end) = remainder.iter().position(|byte| *byte == b'\n') {
                            let line = String::from_utf8_lossy(&remainder[..end]).trim_end_matches('\r').to_string();
                            remainder.drain(..=end);
                            let mut parts = line.splitn(3, '\t');
                            let kind = parts.next().unwrap_or("");
                            let widget = parts.next().unwrap_or("");
                            let value = parts.next().unwrap_or("");
                            match kind {
                                "APPLY" => applied += 1,
                                "INTERCEPT" => intercepted += 1,
                                "MISS" | "REVERT" | "ERROR" => errors += 1,
                                _ => {}
                            }
                            match kind {
                                "READY" => {
                                    ready = true;
                                    session_log(&app, "system", if translate {
                                        "Hook Unreal conectado; aguardando textos para tradução."
                                    } else {
                                        "Observador Unreal conectado; capturando textos somente para análise."
                                    });
                                }
                                "HOOK" => session_log(&app, "system", format!("Observando {widget}: {value}")),
                                "TEXT" | "RICH" | "SNAP" => {
                                    captured += 1;
                                    let category = if widget.contains("NekoScript") || widget.contains("HeroineBubble") || widget.contains("Talk") || widget.contains("Messenger") {
                                        "diálogo provável"
                                    } else { "texto de interface" };
                                    session_log(&app, "output", format!("[UNREAL] {category} [{kind}] {value} ({widget})"));
                                }
                                "QUEUE" => session_log(&app, "system", format!("[UNREAL] Enviado para tradução: {value}")),
                                "APPLY" => session_log(&app, "translation", format!("[UNREAL] Widget atualizado: {value}")),
                                "STABLE" => session_log(&app, "system", format!("[UNREAL] Texto ainda no widget: {value}")),
                                "INTERCEPT" => session_log(&app, "translation", format!("[UNREAL] Substituído antes de SetText: {value}")),
                                "RETRY" => session_log(&app, "system", format!("[UNREAL] Reaplicando texto atualizado: {value}")),
                                "UNMAPPED" => session_log(&app, "system", format!("[UNREAL] Texto UMG sem regra [{widget}]: {value}")),
                                "MISS" | "REVERT" => session_log(&app, "error", format!("[UNREAL] {kind}: {value} ({widget})")),
                                "ERROR" => session_log(&app, "error", format!("Observador Unreal: {widget}: {value}")),
                                _ => {}
                            }
                        }
                    }
                }
            }
            if stop.load(Ordering::Relaxed) { break; }
            thread::sleep(Duration::from_millis(250));
        }
        let summary = format!("UMG · conectado: {} · capturas: {captured} · aplicações confirmadas: {applied} · substituições em cache: {intercepted} · erros ou reversões: {errors}", if ready {"sim"} else {"não"});
        session_log(&app,"system",&summary);
        if let Err(error) = fs::write(path.with_extension("summary"), summary) {
            session_log(&app,"error",format!("Falha ao salvar resumo UMG: {error}"));
        }
        if !ready {
            session_log(&app, "error", "O observador Unreal não confirmou conexão. Nenhum texto foi identificado nesta sessão.");
        } else if captured == 0 {
            session_log(&app, "system", "Observador conectado, mas nenhum texto passou pelos hooks UMG testados nesta sessão.");
        } else {
            session_log(&app, "system", format!("Unreal identificou {captured} texto(s) UMG nesta sessão."));
        }
    })
}

pub(super) fn start(app: &AppHandle, game: &Game, runtimes: &Path, port: Option<u16>, stop: Arc<AtomicBool>)
    -> Result<thread::JoinHandle<()>, String> {
    let log_dir = app.path().app_data_dir().map_err(|error| error.to_string())?.join("unreal-observer");
    fs::create_dir_all(&log_dir).map_err(|error| error.to_string())?;
    let log_path = log_dir.join(format!("{}.log", game.id));
    fs::write(&log_path, b"").map_err(|error| error.to_string())?;
    let bridge_path = log_dir.join(&game.id).join("bridge");
    for subdir in ["requests", "responses"] {
        let dir = bridge_path.join(subdir);
        fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
        for entry in fs::read_dir(&dir).map_err(|error| error.to_string())?.flatten() {
            if entry.file_type().is_ok_and(|kind| kind.is_file()) {
                fs::remove_file(entry.path()).ok();
            }
        }
    }
    let project = install(Path::new(&game.executable_path), runtimes, &log_path, &bridge_path, port.is_some(), game.source_language == "en" && game.target_language == "pb")?;
    session_log(app, "system", format!(
        "Hook Unreal instalado em {}. {}",
        project.display(), if port.is_some() { "Diálogos e menus selecionados usarão o Argos local." }
            else { "Captura somente leitura para mapear os widgets deste jogo." }
    ));
    let proxy = project.join("Binaries/Win64/dwmapi.dll");
    let active = fs::read_to_string(project.join("Binaries/Win64").join(MARKER)).map_err(|e| e.to_string())?;
    let source = runtimes.join(package(&active)).join("dwmapi.dll");
    let report_app = app.clone();
    let log_thread = tail(app.clone(), log_path, stop.clone(), port.is_some());
    let bridge_thread = port.map(|port| bridge::start(app.clone(), game.clone(), bridge_path, port, stop));
    Ok(crate::session::spawn_worker(move || {
        log_thread.join().ok();
        if let (Ok(current),Ok(expected)) = (fs::read(&proxy),fs::read(&source)) {
            if current == expected {
                if let Err(err) = fs::remove_file(&proxy) {
                    session_log(&report_app,"error",format!("Não foi possível retirar o carregador Unreal da sessão: {err}"));
                }
            }
        }
        if let Some(bridge_thread) = bridge_thread { bridge_thread.join().ok(); }
    }))
}

#[cfg(test)]
#[test]
fn generic_offline_installation_and_conflict() {
    let root = std::env::temp_dir().join(format!("sft-ue-{}",uuid::Uuid::new_v4()));
    let bin = root.join("Example/Binaries/Win64");
    fs::create_dir_all(&bin).unwrap();
    fs::create_dir_all(root.join("Example/Content/Paks")).unwrap();
    fs::write(root.join("Example/Content/Paks/test.pak"),b"test").unwrap();
    let exe=bin.join("Example-Win64-Shipping.exe");
    let mut pe=[0u8;70]; pe[..2].copy_from_slice(b"MZ"); pe[60]=64;
    pe[64..].copy_from_slice(b"PE\0\0\x64\x86");
    fs::write(&exe,pe).unwrap();
    let runtime=root.join("runtime");
    let script="ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua";
    for path in FILES.iter().chain(std::iter::once(&script)) {
        let dest=runtime.join("unreal").join(path);
        fs::create_dir_all(dest.parent().unwrap()).unwrap();
        fs::write(dest,if *path==script {include_str!("../../../../engines/unreal/observer.lua")} else {"fixture"}).unwrap();
    }
    fs::write(runtime.join("unreal/version.txt"), VERSION).unwrap();
    let setup=||install(&exe,&runtime,&root.join("log"),&root.join("bridge"),true,true);
    let proxy=bin.join("dwmapi.dll");
    fs::write(&proxy,b"foreign").unwrap();
    assert!(setup().is_err());
    assert_eq!(fs::read(&proxy).unwrap(),b"foreign");
    fs::remove_file(&proxy).unwrap();
    setup().unwrap();
    assert!(fs::read_to_string(bin.join(script)).unwrap().contains(r#"local profile = "generic""#));
    assert!(proxy.is_file());
    assert_eq!(fs::read_to_string(bin.join(MARKER)).unwrap(), VERSION);
    fs::rename(runtime.join("unreal"), runtime.join("unreal-legacy")).unwrap();
    fs::write(runtime.join("unreal-legacy/version.txt"), LEGACY).unwrap();
    fs::write(bin.join(MARKER), LEGACY).unwrap();
    setup().unwrap();
    assert_eq!(fs::read_to_string(bin.join(MARKER)).unwrap(), LEGACY);
    fs::remove_dir_all(root).unwrap();
}
