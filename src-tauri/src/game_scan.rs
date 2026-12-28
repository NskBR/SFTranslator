use super::*;
use notify::{event::ModifyKind, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    collections::{HashMap, HashSet},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::ipc::Channel;

static WATCHES: std::sync::LazyLock<Mutex<HashMap<String, RecommendedWatcher>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

// Saves, logs and translation caches change during gameplay. Only react to
// changes in the game layout or the files used to identify an engine.
fn relevant(event: &notify::Event) -> bool {
    if event.need_rescan() {
        return true;
    }
    if matches!(event.kind, EventKind::Access(_)) {
        return false;
    }
    let layout = matches!(
        event.kind,
        EventKind::Create(_)
            | EventKind::Remove(_)
            | EventKind::Modify(ModifyKind::Name(_))
            | EventKind::Any
    );
    event.paths.iter().any(|path| {
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_ascii_lowercase();
        candidate(path)
            || name.ends_with(".pck")
            || matches!(
                name.as_str(),
                "unityplayer.dll"
                    | "gameassembly.dll"
                    | "assembly-csharp.dll"
                    | "global-metadata.dat"
                    | "rpg_core.js"
                    | "rmmz_core.js"
                    | "rpg_windows.js"
                    | "rmmz_windows.js"
                    | "game.ini"
                    | "rpg_rt.ldb"
                    | "system.json"
            )
            || (layout
                && (path.extension().is_none()
                    || matches!(
                        path.extension()
                            .and_then(|s| s.to_str())
                            .unwrap_or_default()
                            .to_ascii_lowercase()
                            .as_str(),
                        "pak" | "utoc" | "rpa" | "rpy" | "rpyc" | "rgssad" | "rgss2a" | "rgss3a"
                    )
                    || path.is_dir()))
    })
}

#[tauri::command]
pub(super) async fn watch_games_folder(
    folder: String,
    changes: Channel<bool>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut sent: Option<Instant> = None;
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| match event {
                Err(_) => {
                    let _ = changes.send(false);
                }
                Ok(event)
                    if relevant(&event)
                        && sent.is_none_or(|t| t.elapsed() >= Duration::from_millis(200)) =>
                {
                    sent = Some(Instant::now());
                    let _ = changes.send(true);
                }
                _ => {}
            })
            .map_err(|e| e.to_string())?;
        watcher
            .watch(Path::new(&folder), RecursiveMode::Recursive)
            .map_err(|e| e.to_string())?;
        let id = uuid::Uuid::new_v4().to_string();
        WATCHES.lock().unwrap().insert(id.clone(), watcher);
        Ok(id)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(super) async fn unwatch_games_folder(id: String) {
    WATCHES.lock().unwrap().remove(&id);
}

static ACTIVE: Mutex<Option<(String, Arc<AtomicBool>)>> = Mutex::new(None);

#[derive(Clone, Default, Serialize)]
pub(super) struct Progress {
    folders: usize,
    files: usize,
    checked: usize,
    found: usize,
    checking: bool,
}
#[derive(Serialize, Default)]
pub(super) struct Preview {
    games: Vec<Game>,
    duplicates: usize,
    unchanged: usize,
    inaccessible: usize,
}

fn candidate(path: &Path) -> bool {
    if !path
        .extension()
        .is_some_and(|v| v.eq_ignore_ascii_case("exe"))
    {
        return false;
    }
    let name = path
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    ![
        "unins",
        "setup",
        "install",
        "vcredist",
        "vc_redist",
        "dxsetup",
        "ueprereq",
        "ue4prereq",
        "unitycrashhandler",
        "crashreport",
        "crashpad",
        "easyanticheat",
        "dotnet-runtime",
        "directx",
        "pythonw",
    ]
    .iter()
    .any(|s| name.starts_with(*s))
        && !matches!(
            name.as_str(),
            "python"
                | "nwjs_sdk"
                | "notification_helper"
                | "update"
                | "updater"
                | "config"
                | "configuration"
                | "helper"
                | "zsync"
                | "ffmpeg"
                | "unityplayer"
                | "renpy"
                | "redist"
        )
        && ![
            "-setup",
            "_setup",
            "-installer",
            "_installer",
            "-updater",
            "-crashhandler",
        ]
        .iter()
        .any(|s| name.ends_with(*s))
}

fn prepare_candidate(path: String) -> Option<Game> {
    let file = Path::new(&path);
    if !candidate(file) || !fs::symlink_metadata(file).is_ok_and(|m| m.is_file() && !link(&m)) {
        return None;
    }
    let game = prepare_game(path, None).ok()?;
    if game.engine == "Unreal" && game.runtime.as_deref() != Some("UMG Win64") {
        return None;
    }
    Some(game)
}

fn link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    meta.is_symlink()
}

fn identity(game: &Game) -> String {
    let exe = Path::new(&game.executable_path);
    let path = match game.engine.as_str() {
        "Unreal" => engines::by_name("Unreal").unwrap().launch_path(game),
        "Unity"
            if exe
                .with_file_name(format!(
                    "{}_Data",
                    exe.file_stem().unwrap_or_default().to_string_lossy()
                ))
                .is_dir() =>
        {
            exe.to_path_buf()
        }
        _ => exe.parent().unwrap_or(exe).to_path_buf(),
    };
    format!("{}:{}", game.engine, path.to_string_lossy().to_lowercase())
}

fn priority(path: &Path) -> (bool, bool, String) {
    let stem = path
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    let folder = path
        .parent()
        .and_then(Path::file_name)
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    (
        stem.ends_with("-win64-shipping") || stem.ends_with("-32") || stem.ends_with("-console"),
        stem != folder && !matches!(stem.as_str(), "game" | "rpg_rt"),
        stem,
    )
}

// Only store file identity, never executable contents or trusted launch data.
#[derive(Default, Serialize, Deserialize, PartialEq)]
struct ScanIndex {
    folder: PathBuf,
    files: HashMap<PathBuf, (u64, std::time::SystemTime)>,
}

fn scan(
    index_path: Option<&Path>,
    only_new: bool,
    root: PathBuf,
    existing: Vec<Game>,
    stop: &AtomicBool,
    mut notify: impl FnMut(Progress),
) -> Result<Preview, String> {
    let previous: ScanIndex = index_path
        .and_then(|p| fs::read(p).ok())
        .and_then(|bytes| serde_json::from_slice::<ScanIndex>(&bytes).ok())
        .filter(|index| index.folder == root)
        .unwrap_or_default();
    let mut index = ScanIndex {
        folder: root.clone(),
        ..Default::default()
    };
    let mut out = Preview::default();
    let mut progress = Progress::default();
    notify(progress.clone());
    let mut last = Instant::now();
    let mut tick = |p: &Progress| -> Result<(), String> {
        if stop.load(Ordering::Relaxed) {
            return Err("Busca cancelada.".into());
        }
        if last.elapsed() >= Duration::from_millis(100) {
            notify(p.clone());
            last = Instant::now()
        }
        Ok(())
    };
    let mut dirs = vec![root.clone()];
    let mut files = Vec::new();
    while let Some(dir) = dirs.pop() {
        tick(&progress)?;
        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(e) if dir == root => return Err(format!("Não foi possível abrir a pasta. {e}")),
            Err(_) => {
                out.inaccessible += 1;
                continue;
            }
        };
        progress.folders += 1;
        for entry in entries {
            tick(&progress)?;
            let Ok((path, meta)) = entry.and_then(|e| Ok((e.path(), e.metadata()?))) else {
                out.inaccessible += 1;
                continue;
            };
            if link(&meta) {
                continue;
            }
            if meta.is_file() && index_path.is_some()
                && path.extension().is_some_and(|s| s.eq_ignore_ascii_case("pck"))
            {
                if let Ok(modified) = meta.modified() {
                    index.files.insert(path.with_extension("pck"), (meta.len(), modified));
                }
            }
            if meta.is_dir() {
                dirs.push(path)
            } else if meta.is_file() && candidate(&path) {
                if index_path.is_some() {
                    if let Ok(modified) = meta.modified() {
                        index.files.insert(path.clone(), (meta.len(), modified));
                    }
                }
                files.push(path);
                progress.files += 1;
            }
        }
    }
    progress.checking = true;
    files.sort();
    files.sort_by_cached_key(|p| priority(p));
    let mut seen = HashSet::new();
    let mut known = HashSet::new();
    let mut existing_keys = HashMap::new();
    for g in existing {
        tick(&progress)?;
        let key = identity(&g);
        existing_keys.insert(g.executable_path.to_lowercase(), key.clone());
        known.insert(key);
    }
    let mut unity_data = HashMap::new();
    for file in &files {
        tick(&progress)?;
        let dir = file.parent().unwrap();
        if file
            .with_file_name(format!(
                "{}_Data",
                file.file_stem().unwrap().to_string_lossy()
            ))
            .is_dir()
        {
            unity_data
                .entry(dir)
                .or_insert_with(HashSet::new)
                .insert(file);
        }
    }
    for file in &files {
        tick(&progress)?;
        progress.checked += 1;
        if let Some(key) = existing_keys.get(&file.to_string_lossy().to_lowercase()) {
            if seen.insert(key.clone()) {
                out.duplicates += 1;
            }
            continue;
        }
        if only_new
            && index.files.get(&file.with_extension("pck")) == previous.files.get(&file.with_extension("pck"))
            && index
                .files
                .get(file)
                .is_some_and(|stamp| previous.files.get(file) == Some(stamp))
        {
            out.unchanged += 1;
            continue;
        }
        let Some(game) = prepare_candidate(file.to_string_lossy().into_owned()) else {
            continue;
        };
        if game.engine == "Unity"
            && unity_data
                .get(file.parent().unwrap())
                .is_some_and(|set| !set.contains(file))
        {
            continue;
        }
        let key = identity(&game);
        if !seen.insert(key.clone()) {
            continue;
        }
        if known.contains(&key) || existing_keys.contains_key(&game.executable_path.to_lowercase())
        {
            out.duplicates += 1;
            continue;
        }
        out.games.push(game);
        progress.found += 1;
    }
    tick(&progress)?;
    if let Some(path) = index_path.filter(|_| index != previous) {
        let tmp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
        let bytes = serde_json::to_vec(&index).map_err(|e| e.to_string())?;
        fs::write(&tmp, bytes).map_err(|e| format!("Erro ao salvar índice de jogos. {e}"))?;
        if stop.load(Ordering::Relaxed) {
            let _ = fs::remove_file(tmp);
            return Err("Busca cancelada.".into());
        }
        if let Err(e) = fs::rename(&tmp, path) {
            let _ = fs::remove_file(tmp);
            return Err(format!("Erro ao atualizar índice de jogos. {e}"));
        }
    }
    notify(progress);
    out.games.sort_by_cached_key(|g| g.name.to_lowercase());
    Ok(out)
}

#[tauri::command]
pub(super) fn cancel_games_scan(scan_id: String) {
    if let Some((id, stop)) = ACTIVE.lock().unwrap().as_ref() {
        if *id == scan_id {
            stop.store(true, Ordering::Relaxed)
        }
    }
}

#[tauri::command]
pub(super) async fn scan_games_folder(
    app: AppHandle,
    folder: String,
    scan_id: String,
    only_new: Option<bool>,
    progress: Channel<Progress>,
) -> Result<Preview, String> {
    let stop = Arc::new(AtomicBool::new(false));
    {
        let mut active = ACTIVE.lock().unwrap();
        if let Some((_, old)) = active.replace((scan_id.clone(), stop.clone())) {
            old.store(true, Ordering::Relaxed)
        }
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        let existing = {
            let _guard = library::DB.lock().unwrap();
            load_games(&app)?
        };
        let saved = load_settings(&app)?.auto_scan_folder;
        let index_path = if saved.as_deref() == Some(&folder) {
            Some(database_path(&app)?.with_file_name("games-scan-index-v2.json"))
        } else {
            None
        };
        scan(
            index_path.as_deref(),
            only_new.unwrap_or(false),
            PathBuf::from(folder),
            existing,
            &stop,
            |p| {
                let _ = progress.send(p);
            },
        )
    })
    .await;
    let mut active = ACTIVE.lock().unwrap();
    if active.as_ref().is_some_and(|(id, _)| *id == scan_id) {
        *active = None
    }
    result.map_err(|e| e.to_string())?
}

#[tauri::command]
pub(super) async fn import_scanned_games(
    app: AppHandle,
    executable_paths: Vec<String>,
) -> Result<Vec<Game>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let candidates: Vec<_> = executable_paths
            .into_iter()
            .filter_map(prepare_candidate)
            .collect();
        let _guard = library::DB.lock().unwrap();
        let mut games = load_games(&app)?;
        let mut known: HashSet<_> = games.iter().map(identity).collect();
        let mut paths: HashSet<_> = games
            .iter()
            .map(|g| g.executable_path.to_lowercase())
            .collect();
        let added: Vec<_> = candidates
            .into_iter()
            .filter(|g| paths.insert(g.executable_path.to_lowercase()) && known.insert(identity(g)))
            .collect();
        if !added.is_empty() {
            games.extend(added.iter().cloned());
            save_games(&app, &games)?;
        }
        Ok(added)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn monitor_filters_unrelated_changes() {
        use notify::event::{AccessKind, CreateKind};
        let event = |kind, path: &str| notify::Event::new(kind).add_path(PathBuf::from(path));
        let create = EventKind::Create(CreateKind::Any);
        assert!(relevant(&event(create, "Game.exe")));
        assert!(relevant(&event(create, "Game.pck")));
        assert!(relevant(&event(create, "RenPy")));
        assert!(!relevant(&event(create, "UnityCrashHandler64.exe")));
        assert!(!relevant(&event(create, "save.sav")));
        assert!(!relevant(&event(
            EventKind::Access(AccessKind::Any),
            "Game.exe"
        )));
        assert!(!relevant(&event(
            EventKind::Modify(ModifyKind::Any),
            "Player.log"
        )));
    }

    // Optional read-only validation of real exports (one directory per game).
    #[test]
    #[ignore = "requires SFT_GODOT_SAMPLES and SFT_GODOT_COUNT"]
    fn scan_godot_exports() {
        let folder = PathBuf::from(std::env::var_os("SFT_GODOT_SAMPLES").unwrap());
        let expected: usize = std::env::var("SFT_GODOT_COUNT").unwrap().parse().unwrap();
        let preview = scan(None, false, folder, vec![], &AtomicBool::new(false), |_| {}).unwrap();
        for g in &preview.games {
            println!("{} {} {:?}", g.name, g.engine, g.runtime);
            assert_eq!(g.engine, "Godot");
            assert!(!g.executable_path.ends_with(".console.exe"));
        }
        assert_eq!(preview.games.len(), expected);
    }

    #[test]
    fn recursive_scan_filters_helpers_and_existing_games() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let novel = root.join("Collection").join("Novel");
        fs::create_dir_all(novel.join("renpy")).unwrap();
        for file in ["Novel.EXE", "Novel-32.exe", "unins000.exe", "setup.exe"] {
            fs::write(novel.join(file), b"fixture").unwrap();
        }
        let unity = root.join("Platform");
        fs::create_dir_all(unity.join("Jump_Data/Managed")).unwrap();
        for file in [
            "Jump.exe",
            "Jump_Data/Managed/Assembly-CSharp.dll",
            "UnityPlayer.dll",
            "Other.exe",
            "UnityCrashHandler64.exe",
        ] {
            fs::write(unity.join(file), b"fixture").unwrap();
        }
        let stop = AtomicBool::new(false);
        let index = root.join("scan.json");
        let result = scan(Some(&index), false, root.clone(), vec![], &stop, |_| {}).unwrap();
        assert_eq!(
            result
                .games
                .iter()
                .map(|g| g.name.as_str())
                .collect::<Vec<_>>(),
            ["Jump", "Novel"]
        );
        assert!(result.games.iter().all(|g| g.target_language.is_empty()));
        let unchanged = scan(Some(&index), true, root.clone(), vec![], &stop, |_| {}).unwrap();
        assert!(unchanged.games.is_empty());
        assert_eq!(unchanged.unchanged, 4);
        let extra = root.join("New");
        fs::create_dir_all(extra.join("renpy")).unwrap();
        fs::write(extra.join("New.exe"), b"fixture").unwrap();
        let delta = scan(Some(&index), true, root.clone(), vec![], &stop, |_| {}).unwrap();
        assert_eq!(delta.games.len(), 1);
        assert_eq!(delta.games[0].name, "New");
        fs::remove_file(extra.join("New.exe")).unwrap();
        let again = scan(None, false, root.clone(), result.games, &stop, |_| {}).unwrap();
        assert_eq!(again.duplicates, 2);
        assert!(again.games.is_empty());
        assert!(scan(None, false, root.clone(), vec![], &stop, |_| stop
            .store(true, Ordering::Relaxed))
        .is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
