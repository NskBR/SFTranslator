mod detect;
mod observer;
mod bridge;

use std::{fs, net::TcpListener, path::{Path, PathBuf}, process::Command, sync::{atomic::AtomicBool, Arc}};

use tauri::{AppHandle, Manager};

use super::{EngineAdapter, EngineMatch, EngineSession};
use crate::{models_directory, pe_architecture, session::{session_log, spawn_streaming}, EngineHealth, Game};

pub(super) struct Unreal;

impl EngineAdapter for Unreal {
    fn name(&self) -> &'static str { "Unreal" }

    fn translation_available(&self, game: &Game) -> bool {
        let selected = crate::native_game_path(Path::new(&game.executable_path));
        detect::shipping(&selected).is_some()
    }

    fn launch_path(&self, game: &Game) -> PathBuf {
        let selected = crate::native_game_path(Path::new(&game.executable_path));
        detect::shipping(&selected).unwrap_or(selected)
    }

    fn inspect(&self, executable: &Path) -> Option<EngineMatch> {
        detect::packaged_root(executable)?;
        Some(EngineMatch {
            runtime: Some(if detect::shipping(executable).is_some() { "UMG Win64" } else { "Pacote Windows (teste)" }.into()),
            architecture: pe_architecture(executable),
        })
    }

    fn integration_state(&self, game: &Game) -> (bool, String) {
        let executable = crate::native_game_path(Path::new(&game.executable_path));
        let project = detect::packaged_root(&executable);
        if detect::shipping(&executable).is_none() {
            return (false, "Somente reconhecimento. É necessário um pacote Win64 Shipping compatível sem anticheat.".into());
        }
        let installed = project.is_some_and(|root| observer::installed(&root));
        (installed, if installed {
            "UMG instalado. Ativação ao iniciar.".into()
        } else {
            "UMG disponível para tradução offline.".into()
        })
    }

    fn cache_directory(&self, game: &Game) -> Result<PathBuf, String> {
        bridge::cache_directory(game)
    }

    fn start_session(
        &self,
        app: &AppHandle,
        game: &Game,
        runtimes: &Path,
        stop_tail: Arc<AtomicBool>,
    ) -> Result<EngineSession, String> {
        let executable = crate::native_game_path(Path::new(&game.executable_path));
        if detect::shipping(&executable).is_none() {
            session_log(app, "system", "Unreal: apenas reconhecimento. Integração UMG indisponível para este pacote.");
            return Ok(EngineSession { server: None, port: None, log_tail: None, marker: None });
        }
        let launcher = runtimes.join("unity/lt.exe");
        if !launcher.is_file() {
            return Err("Servidor Argos integrado não encontrado no aplicativo.".into());
        }
        let state = app.path().app_data_dir().map_err(|error| error.to_string())?
            .join("unreal").join(&game.id);
        fs::create_dir_all(&state).map_err(|error| error.to_string())?;
        let port = TcpListener::bind("127.0.0.1:0")
            .and_then(|listener| listener.local_addr())
            .map_err(|error| format!("Não foi possível reservar porta local: {error}"))?.port();
        let config = serde_json::json!({
            "source_language": game.source_language,
            "target_language": game.target_language,
            "flow_mode": game.flow_mode,
            "intermediate_language": game.intermediate_language.as_deref().unwrap_or("en"),
            "server": {"port": port}
        });
        fs::write(state.join("unity_uat_config.json"),
            serde_json::to_vec_pretty(&config).map_err(|error| error.to_string())?)
            .map_err(|error| error.to_string())?;
        let mut command = Command::new(&launcher);
        if std::env::var_os("ARGOS_INTRA_THREADS").is_none() {
            // Reserve CPU for the game on smaller machines.
            let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
            command.env("ARGOS_INTRA_THREADS", if cores >= 12 { "4" } else { "2" });
        }
        // Shared lt.exe uses this switch for pair reuse and internal warm-up.
        command.arg("__server__")
            .env("SFTRANSLATOR_UNITY_SESSION", "1")
            .current_dir(launcher.parent().unwrap_or(runtimes))
            .env("UAT_STATE_DIR", &state)
            .env("UAT_MODELS_DIR", models_directory(app)?)
            .env("PYTHONIOENCODING", "utf-8");
        let mut server = spawn_streaming(command, app, "servidor Unreal")?;
        let log_tail = match observer::start(app, game, runtimes, Some(port), stop_tail) {
            Ok(log_tail) => log_tail,
            Err(error) => {
                server.kill().ok();
                server.wait().ok();
                return Err(error);
            }
        };
        session_log(app, "system", format!("Unreal: Argos local {} → {} na porta {port}.",
            game.source_language.to_uppercase(), game.target_language.to_uppercase()));
        Ok(EngineSession { server: Some(server), port: Some(port), log_tail: Some(log_tail), marker: None })
    }

    fn health(&self, runtimes: Option<&Path>, models_present: bool) -> EngineHealth {
        EngineHealth {
            engine: self.name().into(),
            source_found: true,
            runtime_found: runtimes.is_some_and(|root| self.runtime_ready(root)),
            model_found: models_present,
            development: false,
            details: "Tradução de textos UMG em jogos Unreal Win64 Shipping. Use apenas em jogos offline sem anticheat.".into(),
        }
    }

    fn runtime_ready(&self, runtimes: &Path) -> bool {
        observer::ready(runtimes) && runtimes.join("unity/lt.exe").is_file()
    }
}
