use super::*;
use std::path::PathBuf;

pub(super) const ENGINES: [&str; 5] = ["Unity", "Ren'Py", "Godot", "Unreal", "RPG Maker"];

pub(super) fn registration(root: &Path, engine: &str) -> PathBuf {
    root.join("registered").join(engine)
}

pub(super) fn safe(meta: &fs::Metadata) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err("A pasta contém um ponto de redirecionamento.".into());
        }
    }
    if meta.is_symlink() {
        return Err("Link inesperado na instalação.".into());
    }
    Ok(())
}

fn walk(root: &Path, dir: &Path, entries: &mut Vec<(String, u64)>) -> Result<(), String> {
    safe(&fs::symlink_metadata(dir).map_err(err)?)?;
    for item in fs::read_dir(dir).map_err(err)? {
        let path = item.map_err(err)?.path();
        let meta = fs::symlink_metadata(&path).map_err(err)?;
        safe(&meta)?;
        if meta.is_dir() {
            walk(root, &path, entries)?
        } else if meta.is_file() {
            let name = path
                .strip_prefix(root)
                .map_err(err)?
                .to_str()
                .ok_or("Nome inválido.")?
                .replace('\\', "/");
            entries.push((name, meta.len()));
        } else {
            return Err("Tipo de arquivo inesperado.".into());
        }
    }
    Ok(())
}

pub(super) fn inventory(dir: &Path, verify: bool) -> Result<(u64, String), String> {
    let mut entries = Vec::new();
    if dir.try_exists().map_err(err)? {
        walk(dir, dir, &mut entries)?;
    }
    let size = entries.iter().map(|v| v.1).sum();
    let mut tree = Sha256::new();
    if verify {
        entries.sort_unstable();
        for (name, _) in entries {
            if name == ".ready" {
                continue;
            }
            let mut file = File::open(dir.join(&name)).map_err(err)?;
            let mut hash = Sha256::new();
            std::io::copy(&mut file, &mut hash).map_err(err)?;
            tree.update(format!("{:x} {name}\n", hash.finalize()));
        }
    }
    Ok((size, format!("{:x}", tree.finalize())))
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Report {
    exclusive: u64,
    shared: u64,
    script: u64,
    download: u64,
    owners: Vec<&'static str>,
    retained: Vec<&'static str>,
    issues: Vec<&'static str>,
    script_broken: bool,
    installed: bool,
    #[serde(skip)]
    remove: Vec<PathBuf>,
}

fn shared_with(id: &str, engine: &str, others: &[&str]) -> bool {
    // Shared runtimes have an independent lifetime, even with zero owners.
    matches!(id, "minisbd" | "argos") || others
        .iter()
        .any(|&e| e != engine && dependencies(e).is_ok_and(|ids| ids.contains(&id)))
}

fn report(root: &Path, engine: &str, verify: bool) -> Result<Report, String> {
    let ids = dependencies(engine)?;
    let mut result = Report::default();
    let (path, broken) = crate::engine_modules::script_info(engine)?;
    result.script_broken = broken;
    if path.try_exists().map_err(err)? {
        let meta = fs::symlink_metadata(&path).map_err(err)?;
        safe(&meta)?;
        if !meta.is_file() {
            return Err("O registro de scripts não é um arquivo.".into());
        }
        result.script = meta.len();
        result.remove.push(path);
    }
    for dir in [root.to_owned(), root.join("registered")] {
        if dir.try_exists().map_err(err)? {
            safe(&fs::symlink_metadata(dir).map_err(err)?)?;
        }
    }
    let mut owners = Vec::new();
    for e in ENGINES {
        if registration(root, e).try_exists().map_err(err)? {
            let meta = fs::symlink_metadata(registration(root, e)).map_err(err)?;
            safe(&meta)?;
            if !meta.is_file() {
                return Err("Registro de motor inválido.".into());
            }
            owners.push(e);
        }
    }
    result.installed = owners.contains(&engine);
    if result.installed && crate::engine_modules::pending_script(engine).is_some() {
        result.script_broken = true;
    }
    for &id in ids {
        let p = components::current(root, id).package;
        let dir = root.join(&p.sha256);
        let (size, tree) = inventory(&dir, verify)?;
        if !ready(root, id, &p) || (verify && tree != p.tree) {
            result.issues.push(title(id));
            result.download += p.size;
        }
        if shared_with(id, engine, &owners) {
            result.shared += size;
            if size > 0 {
                result.retained.push(title(id));
                for &owner in &owners {
                    if owner != engine && dependencies(owner)?.contains(&id) && !result.owners.contains(&owner) {
                        result.owners.push(owner);
                    }
                }
            }
        } else if result.installed && dir.try_exists().map_err(err)? {
            result.exclusive += size;
            result.remove.push(dir);
        }
    }
    if result.installed {
        result.remove.push(registration(root, engine));
    }
    Ok(result)
}

pub(super) fn remove(paths: &[PathBuf]) -> Result<(), String> {
    // Rename on the same volume as each source. Roll back a partial detach.
    let mut moved: Vec<(&PathBuf, PathBuf)> = Vec::new();
    for path in paths {
        let tmp = path.with_file_name(format!(".remove-{}", uuid::Uuid::new_v4()));
        if let Err(e) = fs::rename(path, &tmp) {
            for (src, dest) in moved.iter().rev() {
                fs::rename(dest, src).map_err(err)?;
            }
            return Err(err(e));
        }
        moved.push((path, tmp));
    }
    for (_, path) in moved {
        if path.is_dir() {
            fs::remove_dir_all(path)
        } else {
            fs::remove_file(path)
        }
        .map_err(|e| format!("Motor desativado. Falha ao liberar todo o espaço: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn engine_maintenance(
    app: AppHandle,
    engine: String,
    action: String,
    expected: Option<u64>,
) -> Result<Report, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = crate::runtime_directory(&app)?;
        let _job = crate::engine_modules::JOB
            .try_lock()
            .map_err(|_| "Aguarde a operação em andamento.")?;
        let task = TASK.lock().unwrap();
        if task.is_some() {
            return Err("Aguarde o download em andamento.".into());
        }
        match action.as_str() {
            "verify" => report(&root, &engine, true),
            "space" => report(&root, &engine, false),
            "remove" => {
                let _guard = crate::library::DB.lock().unwrap();
                if crate::session::game_is_running() {
                    return Err("Encerre as sessões antes de desinstalar.".into());
                }
                let state = report(&root, &engine, false)?;
                if expected != Some(state.exclusive + state.script) {
                    return Err("O espaço mudou. Confira a estimativa novamente.".into());
                }
                remove(&state.remove)?;
                Ok(state)
            }
            _ => Err("Ação desconhecida.".into()),
        }
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keeps_shared_packages_even_after_last_engine() {
        assert!(shared_with("argos", "Godot", &["Godot", "Unity"]));
        assert!(shared_with("argos", "Godot", &["Godot", "Ren'Py"]));
        assert!(shared_with("minisbd", "Unreal", &["Ren'Py"]));
        assert!(!shared_with("ue4ss", "Unreal", &["Unity"]));
        assert!(shared_with("minisbd", "Unity", &["Unity"]));
    }
    #[test]
    fn detects_same_size_corruption() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        fs::write(dir.join("a"), b"hello").unwrap();
        let first = inventory(&dir, true).unwrap();
        fs::write(dir.join("a"), b"world").unwrap();
        assert_ne!(inventory(&dir, true).unwrap().1, first.1);
        remove(&[dir.clone()]).unwrap();
        assert!(!dir.exists());
    }
}
