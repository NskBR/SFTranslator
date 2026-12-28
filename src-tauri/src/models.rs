use crate::{catalog, engines, load_games, required_model_ids, save_games, TranslationModel};
use std::{
    collections::HashMap,
    fs,
    future::{poll_fn, Future},
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    task::Poll,
};
use tauri::{AppHandle, Emitter, Manager};

fn project_root() -> Option<PathBuf> {
    let executable = std::env::current_exe().ok();
    let cwd = std::env::current_dir().ok();
    executable
        .as_deref()
        .and_then(Path::parent)
        .into_iter()
        .chain(cwd.as_deref())
        .chain(Some(Path::new(env!("CARGO_MANIFEST_DIR"))))
        .find_map(|base| {
            base.ancestors()
                .find(|candidate| {
                    candidate.join("engines/uat-renpy").is_dir()
                        && candidate.join("engines/uat-unity").is_dir()
                })
                .map(Path::to_path_buf)
        })
}

pub(crate) fn models_directory(app: &AppHandle) -> Result<PathBuf, String> {
    let destination = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("models");
    if !destination.exists() {
        if let Some(root) = project_root() {
            let legacy = root.join("engines/uat-renpy/models");
            if legacy.is_dir() {
                engines::copy_legacy_models(&legacy, &destination)?;
            }
        }
        fs::create_dir_all(&destination).map_err(|e| e.to_string())?;
    }
    Ok(destination)
}

#[tauri::command]
pub(crate) fn delete_model(app: AppHandle, model_id: String) -> Result<(), String> {
    let packages = models_directory(&app)?.join("argos-translate/packages");
    let entries = fs::read_dir(&packages).map_err(|e| e.to_string())?;
    let mut removed = false;
    for entry in entries.flatten() {
        let metadata = entry.path().join("metadata.json");
        let Ok(bytes) = fs::read(metadata) else {
            continue;
        };
        let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) else {
            continue;
        };
        let id = format!(
            "{}-{}",
            value["from_code"].as_str().unwrap_or(""),
            value["to_code"].as_str().unwrap_or("")
        );
        if id == model_id {
            fs::remove_dir_all(entry.path())
                .map_err(|e| format!("Não foi possível apagar o modelo: {e}"))?;
            removed = true;
        }
    }
    if !removed {
        return Err("Modelo não encontrado.".into());
    }
    let mut games = load_games(&app)?;
    let installed = catalog::installed_packages(&models_directory(&app)?.join("argos-translate"));
    for game in &mut games {
        if required_model_ids(game).iter().any(|id| id == &model_id) {
            game.model_installed = required_model_ids(game)
                .iter()
                .all(|id| installed.contains_key(id));
            if !game.model_installed {
                game.status = "Modelo necessário".into();
            }
        }
    }
    save_games(&app, &games)
}

struct Transfer {
    id: String,
    cancel: Option<tauri::async_runtime::Sender<()>>,
}

static TRANSFERS: LazyLock<Mutex<HashMap<String, Transfer>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

struct DownloadGuard(String);
impl Drop for DownloadGuard {
    fn drop(&mut self) {
        TRANSFERS.lock().unwrap().remove(&self.0);
    }
}

#[tauri::command]
pub(crate) fn cancel_model_download(model_id: String, task_id: String) -> bool {
    let mut transfers = TRANSFERS.lock().unwrap();
    let Some(task) = transfers
        .get_mut(&model_id)
        .filter(|task| task.id == task_id)
    else {
        return false;
    };
    task.cancel
        .take()
        .is_some_and(|sender| sender.try_send(()).is_ok())
}

#[tauri::command]
pub(crate) async fn download_model(
    app: AppHandle,
    model_id: String,
    task_id: String,
) -> Result<bool, String> {
    let (sender, receiver) = tauri::async_runtime::channel(1);
    {
        let mut transfers = TRANSFERS.lock().unwrap();
        if transfers.contains_key(&model_id) {
            return Err("Este modelo já está sendo baixado.".into());
        }
        transfers.insert(
            model_id.clone(),
            Transfer {
                id: task_id.clone(),
                cancel: Some(sender),
            },
        );
    }
    let _guard = DownloadGuard(model_id.clone());
    let result = cancellable(receiver, fetch_package(&app, &model_id, &task_id)).await;
    // The same lock orders a last-moment cancel against the start of installation.
    if TRANSFERS
        .lock()
        .unwrap()
        .get_mut(&model_id)
        .unwrap()
        .cancel
        .take()
        .is_none()
    {
        return Ok(false);
    }
    let Some(result) = result else {
        return Ok(false);
    };
    let (models_root, version, bytes) = result?;
    app.emit(
        "model-download-progress",
        serde_json::json!({"taskId": task_id,"modelId":model_id,"progress":100}),
    )
    .ok();
    tauri::async_runtime::spawn_blocking(move || {
        install_package(models_root, model_id, version, bytes)
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(true)
}

// Dropping the HTTP future also cancels a stalled connection or body read.
async fn cancellable<T>(
    mut receiver: tauri::async_runtime::Receiver<()>,
    request: impl Future<Output = T>,
) -> Option<T> {
    let mut download = std::pin::pin!(request);
    poll_fn(|cx| {
        if receiver.poll_recv(cx).is_ready() {
            return Poll::Ready(None);
        }
        download.as_mut().poll(cx).map(Some)
    })
    .await
}

async fn fetch_package(
    app: &AppHandle,
    model_id: &str,
    task_id: &str,
) -> Result<(PathBuf, String, Vec<u8>), String> {
    let models_root = models_directory(app)?.join("argos-translate");
    let catalog = catalog::load_catalog(&models_root);
    let package = catalog
        .iter()
        .find(|value| {
            format!(
                "{}-{}",
                value["from_code"].as_str().unwrap_or(""),
                value["to_code"].as_str().unwrap_or("")
            ) == model_id
        })
        .ok_or("Fluxo não encontrado no catálogo Argos.")?;
    let url = package["links"]
        .as_array()
        .and_then(|links| {
            links
                .iter()
                .filter_map(|link| link.as_str())
                .find(|link| link.starts_with("https://"))
        })
        .ok_or("Este pacote não possui uma fonte HTTPS compatível.")?;
    let mut response = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(20))
        .read_timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Falha no download: {e}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "Servidor Argos respondeu com {}.",
            response.status()
        ));
    }
    let total = response.content_length().unwrap_or(0);
    let mut bytes = Vec::new();
    let mut last_progress = None;
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Download incompleto: {e}"))?
    {
        bytes.extend_from_slice(&chunk);
        let progress = if total > 0 {
            ((bytes.len() as u64 * 100) / total).min(99)
        } else {
            0
        };
        if last_progress == Some(progress) {
            continue;
        }
        last_progress = Some(progress);
        app.emit(
            "model-download-progress",
            serde_json::json!({"taskId":task_id,"modelId": model_id, "progress": progress}),
        )
        .ok();
    }
    let version = package["package_version"]
        .as_str()
        .unwrap_or("unknown")
        .replace('.', "_");
    Ok((models_root, version, bytes))
}

struct Staging(PathBuf);
impl Drop for Staging {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn install_package(
    models_root: PathBuf,
    model_id: String,
    version: String,
    bytes: Vec<u8>,
) -> Result<(), String> {
    let packages = models_root.join("packages");
    fs::create_dir_all(&packages).map_err(|e| e.to_string())?;
    let staging = packages.join(format!(".download-{model_id}"));
    if staging.exists() {
        fs::remove_dir_all(&staging).map_err(|e| e.to_string())?;
    }
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let _cleanup = Staging(staging.clone());
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes))
        .map_err(|e| format!("Pacote Argos inválido: {e}"))?;
    for index in 0..archive.len() {
        let mut file = archive.by_index(index).map_err(|e| e.to_string())?;
        let Some(relative) = file.enclosed_name() else {
            continue;
        };
        let output = staging.join(relative);
        if file.is_dir() {
            fs::create_dir_all(&output).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = output.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut target = fs::File::create(output).map_err(|e| e.to_string())?;
            std::io::copy(&mut file, &mut target).map_err(|e| e.to_string())?;
        }
    }
    fn find_package_root(directory: &Path) -> Option<PathBuf> {
        if directory.join("metadata.json").is_file() {
            return Some(directory.to_path_buf());
        }
        fs::read_dir(directory).ok()?.flatten().find_map(|entry| {
            let path = entry.path();
            if path.is_dir() {
                find_package_root(&path)
            } else {
                None
            }
        })
    }
    let Some(package_root) = find_package_root(&staging) else {
        return Err("O pacote baixado não contém metadata.json.".into());
    };
    let destination = packages.join(format!(
        "translate-{}-{}",
        model_id.replace('-', "_"),
        version
    ));
    let read_id = |path: &std::path::Path| {
        let value = serde_json::from_slice(&fs::read(path.join("metadata.json")).ok()?).ok()?;
        catalog::pair_id(&value)
    };
    if !catalog::valid_model(&package_root) || read_id(&package_root).as_ref() != Some(&model_id) {
        return Err("O pacote não contém um modelo válido para o par selecionado.".into());
    }
    let backup = packages.join(format!(".invalid-{}",uuid::Uuid::new_v4()));
    let replacing = destination.exists();
    if replacing {
        if catalog::valid_model(&destination) && read_id(&destination).as_ref() == Some(&model_id) {
            return Ok(());
        }
        fs::rename(&destination,&backup).map_err(|e|format!("Falha ao reservar modelo anterior: {e}"))?;
    }
    if let Err(e) = fs::rename(&package_root,&destination) {
        if replacing { fs::rename(&backup,&destination).map_err(|err|err.to_string())?; }
        return Err(format!("Falha ao instalar o modelo: {e}"));
    }
    if replacing { let _ = fs::remove_dir_all(backup); }
    Ok(())
}

#[tauri::command]
pub(crate) fn list_models(app: AppHandle) -> Result<Vec<TranslationModel>, String> {
    let games = load_games(&app).unwrap_or_default();
    let models_root = models_directory(&app)?.join("argos-translate");
    let (installed,failed) = catalog::package_status(&models_root);
    let mut catalog = catalog::load_catalog(&models_root);
    for value in installed.values() {
        catalog.retain(|entry| catalog::pair_id(entry) != catalog::pair_id(value));
        catalog.push(value.clone());
    }
    Ok(catalog
        .into_iter()
        .filter_map(|value| {
            let from_code = value.get("from_code")?.as_str()?.to_string();
            let to_code = value.get("to_code")?.as_str()?.to_string();
            let id = format!("{from_code}-{to_code}");
            let used_by = games
                .iter()
                .filter(|game| {
                    game.model_installed && required_model_ids(game).iter().any(|pair| pair == &id)
                })
                .count();
            Some(TranslationModel {
                failed: failed.contains(&id),
                installed: installed.contains_key(&id),
                id,
                from_name: value
                    .get("from_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&from_code)
                    .to_string(),
                to_name: value
                    .get("to_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&to_code)
                    .to_string(),
                version: value
                    .get("package_version")
                    .and_then(|v| v.as_str())
                    .unwrap_or("—")
                    .to_string(),
                from_code,
                to_code,
                used_by,
            })
        })
        .collect())
}

#[cfg(test)]
mod download_tests {
    use super::*;

    #[test]
    fn only_current_attempt_can_cancel_a_stalled_download() {
        let id = uuid::Uuid::new_v4().to_string();
        let _guard = DownloadGuard(id.clone());
        let (sender, receiver) = tauri::async_runtime::channel(1);
        TRANSFERS.lock().unwrap().insert(
            id.clone(),
            Transfer {
                id: "current".into(),
                cancel: Some(sender),
            },
        );
        assert!(!cancel_model_download(id.clone(), "old".into()));
        let mut started = false;
        let result = tauri::async_runtime::block_on(cancellable(
            receiver,
            poll_fn(|_| {
                assert!(!started);
                started = true;
                assert!(cancel_model_download(id.clone(), "current".into()));
                Poll::<()>::Pending
            }),
        ));
        assert!(started && result.is_none());
        assert!(!cancel_model_download(id, "current".into()));
    }

    #[test]
    fn invalid_package_leaves_no_partial_files() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        assert!(install_package(root.clone(), "en-pb".into(), "1".into(), vec![0, 1]).is_err());
        assert_eq!(std::fs::read_dir(root.join("packages")).unwrap().count(), 0);
        std::fs::remove_dir(root.join("packages")).unwrap();
        std::fs::remove_dir(root).unwrap();
    }
}
