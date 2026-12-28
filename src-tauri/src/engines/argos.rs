use crate::{models_directory, session::spawn_streaming, Game};
use std::{
    fs,
    net::TcpListener,
    path::Path,
    process::{Child, Command},
};
use tauri::{AppHandle, Manager};

pub(super) fn start(
    app: &AppHandle,
    game: &Game,
    runtimes: &Path,
    namespace: &str,
) -> Result<(Child, u16), String> {
    let launcher = crate::native::folder(runtimes,"argos").join("unity/lt.exe");
    if !launcher.is_file() {
        return Err("Servidor Argos integrado não encontrado no aplicativo.".into());
    }
    let state = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join(namespace)
        .join(&game.id);
    fs::create_dir_all(&state).map_err(|error| error.to_string())?;
    let port = TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .map_err(|error| format!("Não foi possível reservar porta local: {error}"))?
        .port();
    let config = serde_json::json!({
        "source_language": game.source_language,
        "target_language": game.target_language,
        "flow_mode": game.flow_mode,
        "intermediate_language": game.intermediate_language.as_deref().unwrap_or("en"),
        "sft_terms": crate::cache_admin::center::rules(game)?,
        "server": {"port": port}
    });
    fs::write(
        state.join("unity_uat_config.json"),
        serde_json::to_vec_pretty(&config).map_err(|error| error.to_string())?,
    )
    .map_err(|error| error.to_string())?;
    let mut command = Command::new(&launcher);
    if std::env::var_os("ARGOS_INTRA_THREADS").is_none() {
        // Reserve CPU for the game on smaller machines.
        let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
        command.env("ARGOS_INTRA_THREADS", if cores >= 12 { "4" } else { "2" });
    }
    // Shared lt.exe uses this switch for pair reuse and internal warm-up.
    command
        .arg("__server__")
        .env("SFTRANSLATOR_UNITY_SESSION", "1")
        .current_dir(launcher.parent().unwrap_or(runtimes))
        .env("UAT_STATE_DIR", &state)
        .env("UAT_MODELS_DIR", models_directory(app)?)
        .env("PYTHONIOENCODING", "utf-8");
    let server = spawn_streaming(command, app, &format!("servidor {}", game.engine))?;
    Ok((server, port))
}
