use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::io::Write;
static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn root(app: &AppHandle) -> Result<PathBuf, String> {
    let p = app.path().app_data_dir().map_err(err)?.join("feedback");
    fs::create_dir_all(&p).map_err(err)?;
    Ok(p)
}
fn list(app: &AppHandle) -> Result<Vec<PathBuf>, String> {
    let mut paths = Vec::new();
    for item in fs::read_dir(root(app)?).map_err(err)? {
        let item = item.map_err(err)?;
        if item.file_type().map_err(err)?.is_dir()
            && uuid::Uuid::parse_str(&item.file_name().to_string_lossy()).is_ok()
            && item.path().join("report.json").is_file()
        {
            paths.push(item.path())
        }
    }
    Ok(paths)
}
#[tauri::command]
pub fn store_report(
    app: AppHandle,
    category: String,
    description: String,
    console: String,
    images: Vec<String>,
) -> Result<(), String> {
    let _lock = LOCK.lock().unwrap();
    if description.trim().is_empty()
        || description.len() > 24000
        || console.len() > 100000
        || category.len() > 80
        || images.len() > 3
    {
        return Err("Relato inválido ou muito grande.".into());
    }
    let id = uuid::Uuid::new_v4().to_string();
    let folder = root(&app)?.join(&id);
    let mut files = Vec::new();
    for image in images {
        let (prefix, data) = image.split_once(',').ok_or("Imagem inválida")?;
        let ext = match prefix {
            "data:image/png;base64" => "png",
            "data:image/jpeg;base64" => "jpg",
            "data:image/webp;base64" => "webp",
            _ => return Err("Formato inválido".into()),
        };
        if data.len() > 8400000 {
            return Err("Imagem muito grande".into());
        }
        files.push((ext, STANDARD.decode(data).map_err(err)?));
    }
    let info = serde_json::json!({"id":id,"created":chrono::Utc::now().to_rfc3339(),"version":env!("CARGO_PKG_VERSION"),"category":category,"description":description,"console":console,"images":files.len()});
    fs::create_dir(&folder).map_err(err)?;
    let result = (|| -> Result<(), String> {
        for (i, (ext, data)) in files.iter().enumerate() {
            fs::write(folder.join(format!("print-{}.{ext}", i + 1)), data).map_err(err)?
        }
        fs::write(
            folder.join("report.json"),
            serde_json::to_vec_pretty(&info).map_err(err)?,
        )
        .map_err(err)
    })();
    if result.is_err() {
        fs::remove_dir_all(folder).ok();
    }
    result
}
#[tauri::command]
pub fn reports(app: AppHandle) -> Result<Vec<serde_json::Value>, String> {
    let _lock = LOCK.lock().unwrap();
    list(&app)?
        .iter()
        .map(|p| {
            serde_json::from_slice(&fs::read(p.join("report.json")).map_err(err)?).map_err(err)
        })
        .collect()
}
#[tauri::command]
pub fn clear_reports(app: AppHandle) -> Result<(), String> {
    let _lock = LOCK.lock().unwrap();
    for folder in list(&app)? {
        fs::remove_dir_all(folder).map_err(err)?
    }
    Ok(())
}
#[tauri::command]
pub async fn export_reports(app: AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = LOCK.lock().unwrap();
        let path = app
            .path()
            .download_dir()
            .map_err(err)?
            .join(format!("SFTranslator-{}.zip", uuid::Uuid::new_v4()));
        let mut zip = zip::ZipWriter::new(fs::File::create_new(&path).map_err(err)?);
        for folder in list(&app)? {
            for entry in fs::read_dir(&folder).map_err(err)? {
                let e = entry.map_err(err)?;
                let name = e.file_name().to_string_lossy().into_owned();
                if !e.file_type().map_err(err)?.is_file()
                    || !(name == "report.json" || name.starts_with("print-"))
                {
                    continue;
                }
                zip.start_file(
                    format!("{}/{}", folder.file_name().unwrap().to_string_lossy(), name),
                    zip::write::SimpleFileOptions::default(),
                )
                .map_err(err)?;
                std::io::copy(&mut fs::File::open(e.path()).map_err(err)?, &mut zip)
                    .map_err(err)?;
            }
        }
        zip.finish().map_err(err)?.flush().map_err(err)?;
        Ok::<_, String>(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(err)?
}
