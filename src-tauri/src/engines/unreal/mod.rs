mod detect;
mod observer;
mod bridge;

use std::{path::{Path, PathBuf}, sync::{atomic::AtomicBool, Arc}};

use tauri::AppHandle;

use super::{EngineAdapter, EngineMatch, EngineSession};
use crate::{pe_architecture, session::session_log, EngineHealth, Game};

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
        let (mut server, port) = super::argos::start(app,game,runtimes,"unreal")?;
        let log_tail = match observer::start(app, game, &crate::native::folder(runtimes,"ue4ss"), Some(port), stop_tail) {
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
            native: None,
            engine: self.name().into(),
            source_found: true,
            runtime_found: runtimes.is_some_and(|root| self.runtime_ready(root)),
            model_found: models_present,
            development: false,
            details: "Tradução de textos UMG em jogos Unreal Win64 Shipping. Use apenas em jogos offline sem anticheat.".into(),
        }
    }

    fn runtime_ready(&self, runtimes: &Path) -> bool {
        observer::ready(&crate::native::folder(runtimes,"ue4ss")) && crate::native::folder(runtimes,"argos").join("unity/lt.exe").is_file()
    }
}
