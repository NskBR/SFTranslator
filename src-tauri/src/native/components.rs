use super::*;
use crate::engine_modules as catalog;
use base64::{engine::general_purpose::STANDARD, Engine};
use semver::Version;
use serde_json::{json, Value};

const IDS: [&str; 4] = ["argos", "renpy", "minisbd", "ue4ss"];
const INITIAL: &str = "1.0.0";

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Release {
    id: String,
    version: String,
    min_app: String,
    pub(super) package: Package,
    notes: String,
    signature: String,
}

fn version(s: &str) -> Result<Version, String> {
    let v = Version::parse(s).map_err(err)?;
    if !v.pre.is_empty() || !v.build.is_empty() {
        return Err("Versão inválida.".into());
    }
    Ok(v)
}

impl Release {
    fn compatible(&self) -> bool {
        version(&self.min_app)
            .is_ok_and(|min| min <= Version::parse(env!("CARGO_PKG_VERSION")).unwrap())
    }
    fn newer(&self, other: &Self) -> bool {
        version(&self.version).ok() > version(&other.version).ok()
    }
    fn verify(&self) -> Result<(), String> {
        let p = &self.package;
        version(&self.version)?;
        version(&self.min_app)?;
        if !IDS.contains(&self.id.as_str())
            || self.notes.len() > 2048
            || !(1..=50000).contains(&p.files)
            || !(1..=536870912).contains(&p.size)
            || !(1..=2147483648).contains(&p.unpacked)
            || [&p.sha256, &p.tree].iter().any(|s| {
                s.len() != 64
                    || !s
                        .bytes()
                        .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
            })
        {
            return Err("Metadados do componente inválidos.".into());
        }
        let message = format!(
            "SFTranslator/native/windows-x64/1\n{}\n{}\n{}\n{}\n{}\n{}\n{}\n{}\n{}",
            self.id,
            self.version,
            self.min_app,
            p.sha256,
            p.tree,
            p.size,
            p.unpacked,
            p.files,
            self.notes
        );
        let key = STANDARD.decode(catalog::PUBLIC.trim()).map_err(err)?;
        ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, key)
            .verify(
                message.as_bytes(),
                &STANDARD.decode(&self.signature).map_err(err)?,
            )
            .map_err(|_| format!("Assinatura inválida para {}.", self.id))
    }
}

pub(crate) fn validate(entries: &[Release]) -> Result<(), String> {
    let mut seen = std::collections::HashSet::new();
    for item in entries {
        if !seen.insert(&item.id) {
            return Err("Componente duplicado.".into());
        }
        item.verify()?;
    }
    Ok(())
}

pub(crate) fn check_upgrade(old: &[Release], new: &[Release]) -> Result<(), String> {
    for item in old {
        if !new
            .iter()
            .any(|n| n.id == item.id && (n.signature == item.signature || n.newer(item)))
        {
            return Err(format!(
                "Catálogo anterior ou conflitante para {}.",
                item.id
            ));
        }
    }
    Ok(())
}

fn active_path(root: &Path, id: &str) -> PathBuf {
    root.join(format!("active-{id}.json"))
}

pub(super) fn current(root: &Path, id: &str) -> Release {
    let package = packages()[id].clone();
    let base = catalog::bundled_components()
        .iter()
        .find(|r| r.id == id && r.package == package && r.compatible())
        .cloned()
        .unwrap_or_else(|| Release {
            id: id.into(),
            version: INITIAL.into(),
            min_app: "0.0.0".into(),
            package,
            signature: String::new(),
            notes: String::new(),
        });
    let active = catalog::read(&active_path(root, id), 16384)
        .ok()
        .and_then(|raw| serde_json::from_str::<Release>(&raw).ok())
        .filter(|r| r.id == id && r.verify().is_ok() && r.compatible() && r.newer(&base));
    active.unwrap_or(base)
}

fn owners(root: &Path, id: &str) -> Result<Vec<&'static str>, String> {
    let mut users = Vec::new();
    for engine in maintenance::ENGINES {
        if dependencies(engine)?.contains(&id)
            && maintenance::registration(root, engine)
                .try_exists()
                .map_err(err)?
        {
            users.push(engine);
        }
    }
    Ok(users)
}

// New installs can use the latest signed release. Existing installs only
// change through explicit update, and repair always uses the active version.
pub(super) fn for_install(root: &Path, id: &str) -> Release {
    let base = current(root, id);
    if root.join(&base.package.sha256).exists() || owners(root, id).map_or(true, |u| !u.is_empty())
    {
        return base;
    }
    catalog::component_catalog()
        .into_iter()
        .find(|r| r.id == id && r.compatible() && r.newer(&base))
        .unwrap_or(base)
}

pub(super) fn activate(root: &Path, release: &Release) -> Result<(), String> {
    if release.newer(&current(root, &release.id)) {
        release.verify()?;
        if !ready(root, &release.id, &release.package) {
            return Err("Pacote incompleto.".into());
        }
        catalog::write(
            &active_path(root, &release.id),
            &serde_json::to_vec(release).map_err(err)?,
        )?;
    }
    Ok(())
}

fn list(root: &Path, verify: &str) -> Result<Vec<Value>, String> {
    let releases = catalog::component_catalog();
    IDS.iter()
        .map(|&id| {
            let active = current(root, id);
            let p = &active.package;
            let dir = root.join(&p.sha256);
            let installed = dir.try_exists().map_err(err)?;
            let valid = ready(root, id, p)
                && (verify != id || maintenance::inventory(&dir, true)?.1 == p.tree);
            let users = owners(root, id)?;
            let next = releases.iter().find(|r| r.id == id && r.newer(&active));
            let target = next.filter(|r| r.compatible());
            Ok(
                json!({"id":id,"name":title(id),"version":active.version,"installed":installed,
                    "broken":!valid && (installed||!users.is_empty()),"users":users,
                    "size":p.size,"unpacked":p.unpacked,"digest":p.sha256,
                    "available":target.map(|r|&r.version),"bytes":target.map(|r|r.package.size),
                    "notes":next.map(|r|&r.notes).unwrap_or(&active.notes),
                    "required":next.filter(|r|!r.compatible()).map(|r|&r.min_app)
                }),
            )
        })
        .collect()
}

fn change(
    app: &AppHandle,
    root: &Path,
    id: &str,
    action: &str,
    expected: &str,
    task: &str,
) -> Result<(), String> {
    if crate::session::game_is_running() {
        return Err("Encerre os jogos antes de alterar componentes.".into());
    }
    let active = current(root, id);
    let path = root.join(&active.package.sha256);
    if action == "remove" {
        let _guard = crate::library::DB.lock().unwrap();
        if active.package.sha256 != expected
            || !owners(root, id)?.is_empty()
            || crate::session::game_is_running()
        {
            return Err("O componente mudou ou está em uso. Confira os motores vinculados.".into());
        }
        maintenance::inventory(&path, false)?;
        return maintenance::remove(&[path]);
    }
    let next = match action {
        "repair" => active.clone(),
        "install" | "update" => catalog::component_catalog()
            .into_iter()
            .find(|r| r.id == id && r.compatible() && r.newer(&active))
            .or_else(|| (action == "install").then_some(active.clone()))
            .ok_or("Atualização indisponível.")?,
        _ => return Err("Ação inválida.".into()),
    };
    if next.version != expected {
        return Err("A versão mudou. Confira o catálogo novamente.".into());
    }
    fetch(app, root, &[(id, next.package.clone())], task, true)?;
    if cancelled() {
        return Err("Download cancelado.".into());
    }
    if next.newer(&active) {
        let _guard = crate::library::DB.lock().unwrap();
        if crate::session::game_is_running() {
            return Err("Encerre os jogos antes de ativar a atualização.".into());
        }
        activate(root, &next)?;
        if path != root.join(&next.package.sha256)
            && path.is_dir()
            && maintenance::inventory(&path, false).is_ok()
        {
            if let Err(e) = maintenance::remove(&[path]) {
                eprintln!("Pacote anterior preservado: {e}")
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn native_components(
    app: AppHandle,
    action: String,
    id: Option<String>,
    expected: Option<String>,
    task_id: Option<String>,
) -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = crate::runtime_directory(&app)?;
        if root.try_exists().map_err(err)? {
            maintenance::safe(&fs::symlink_metadata(&root).map_err(err)?)?;
        }
        if action == "list" {
            return list(&root, "");
        }
        let id = id
            .as_deref()
            .filter(|id| IDS.contains(id))
            .ok_or("Componente desconhecido.")?;
        let _job = catalog::JOB
            .try_lock()
            .map_err(|_| "Aguarde a operação em andamento.")?;
        let task = task_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        {
            let mut guard = TASK.lock().unwrap();
            if guard.is_some() {
                return Err("Aguarde o download em andamento.".into());
            }
            *guard = Some((task.clone(), false));
        }
        let result = if action == "verify" {
            list(&root, id)
        } else {
            change(
                &app,
                &root,
                id,
                &action,
                expected.as_deref().unwrap_or(""),
                &task,
            )
            .and_then(|_| list(&root, ""))
        };
        TASK.lock().unwrap().take();
        result
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn clean_install_selects_signed_argos_without_changing_repair_target() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let signed = catalog::component_catalog().into_iter()
            .find(|r| r.id == "argos" && r.compatible()).unwrap();
        signed.verify().unwrap();
        assert_eq!(for_install(&root, "argos").package, signed.package);
        assert_eq!(current(&root, "argos").package, packages()["argos"]);
    }

    #[test]
    fn reject_untrusted_and_stale_entries() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let old = current(&root, "minisbd");
        let mut next = old.clone();
        next.version = "9999.0.0".into();
        next.signature = "AA==".into();
        assert!(validate(&[next.clone()]).is_err());
        assert!(check_upgrade(&[next], &[old]).is_err());
        assert!(owners(&root, "argos").unwrap().is_empty());
        fs::create_dir_all(root.join("registered")).unwrap();
        fs::write(maintenance::registration(&root, "Unity"), b"").unwrap();
        assert_eq!(owners(&root, "argos").unwrap(), vec!["Unity"]);
        assert_eq!(owners(&root, "minisbd").unwrap(), vec!["Unity"]);
        assert!(owners(&root, "renpy").unwrap().is_empty());
        fs::remove_dir_all(root).unwrap();
    }
}
