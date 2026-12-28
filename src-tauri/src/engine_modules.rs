//! Signed script packs. Downloaded files are data until a known adapter requests
//! its own verified entry. Never take a path or a download URL from the webview.
use base64::{engine::general_purpose::STANDARD, Engine};
use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::Duration,
};

static ROOT: OnceLock<PathBuf> = OnceLock::new();
pub(crate) static JOB: Mutex<()> = Mutex::new(());
const BASE:&str="https://raw.githubusercontent.com/NskBR/SFTranslator/refs/heads/codex/sftranslator-tauri/engines/";
const BUILTIN: &str = include_str!("../../engines/manifest.json");
pub(crate) const PUBLIC: &str = include_str!("../../engines/catalog.pub");
const PACKS: [(&str, &str, &[&str]); 5] = [
    (
        "godot",
        "Godot",
        &["godot/translator.gd", "godot/translator3.gd"],
    ),
    ("rpgmaker", "RPG Maker", &["rpgmaker/js/SFTranslator.js"]),
    ("unreal", "Unreal", &["unreal/observer.lua"]),
    (
        "renpy",
        "Ren'Py",
        &[
            "uat-renpy/game/uat_hook.rpy",
            "uat-renpy/uat/uat_hook.py",
            "uat-renpy/uat/uat_hook_legacy.py",
            "uat-renpy/uat/uat_log.py",
            "uat-renpy/uat/uat_lt.py",
        ],
    ),
    ("unity", "Unity", &["uat-unity/loaders.json"]),
];
#[derive(Clone, Serialize, Deserialize)]
struct Asset {
    path: String,
    size: usize,
    sha256: String,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Spec {
    id: String,
    version: String,
    min_app: String,
    files: Vec<Asset>,
    signature: String,
}
#[derive(Serialize, Deserialize)]
struct Catalog {
    schema: u32,
    modules: Vec<Spec>,
    #[serde(default)]
    changelogs: Value,
    #[serde(default)]
    components: Vec<crate::native::components::Release>,
}
#[derive(Serialize, Deserialize)]
struct Pack {
    spec: Spec,
    contents: Vec<String>,
}
#[derive(Default, Serialize, Deserialize)]
struct State {
    active: Option<Pack>,
    previous: Option<Pack>,
}

pub fn init(path: PathBuf) {
    let _ = ROOT.set(path);
}
fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn root() -> Result<&'static Path, String> {
    ROOT.get()
        .map(PathBuf::as_path)
        .ok_or("Pasta de motores indisponível.".into())
}
fn version(s: &str) -> Result<Version, String> {
    Version::parse(s).map_err(error)
}
fn compatible(spec: &Spec) -> bool {
    version(&spec.min_app).is_ok_and(|v| v <= Version::parse(env!("CARGO_PKG_VERSION")).unwrap())
}
fn verify(spec: &Spec, id: &str, paths: &[&str]) -> Result<(), String> {
    if spec.id != id || paths.len() != spec.files.len() {
        return Err("Estrutura de módulo incompatível.".into());
    }
    version(&spec.version)?;
    version(&spec.min_app)?;
    let mut data = format!("SFTranslator/1\n{id}\n{}\n{}", spec.version, spec.min_app);
    for (f, path) in spec.files.iter().zip(paths) {
        if f.path != *path
            || !(1..=2097152).contains(&f.size)
            || f.sha256.len() != 64
            || !f.sha256.bytes().all(|c| c.is_ascii_hexdigit())
        {
            return Err("Arquivo não autorizado no catálogo.".into());
        }
        data.push_str(&format!("\n{} {} {}", f.path, f.size, f.sha256));
    }
    let key = STANDARD.decode(PUBLIC.trim()).map_err(error)?;
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, key)
        .verify(
            data.as_bytes(),
            &STANDARD.decode(&spec.signature).map_err(error)?,
        )
        .map_err(|_| format!("Assinatura inválida para {id}."))
}
fn parse(raw: &str) -> Result<Catalog, String> {
    let catalog: Catalog = serde_json::from_str(raw).map_err(error)?;
    if catalog.schema != 1 || catalog.modules.len() != PACKS.len() {
        return Err("Catálogo incompatível.".into());
    }
    for ((id, _, paths), spec) in PACKS.iter().zip(&catalog.modules) {
        verify(spec, id, paths)?;
    }
    crate::native::components::validate(&catalog.components)?;
    Ok(catalog)
}
fn check(f: &Asset, body: &str) -> Result<(), String> {
    if body.len() != f.size || format!("{:x}", Sha256::digest(body.as_bytes())) != f.sha256 {
        return Err(format!("Falha de integridade em {}.", f.path));
    }
    Ok(())
}
fn at_least(spec: &Spec, base: &Spec) -> bool {
    // Both versions were validated by verify. Reject conflicting releases too.
    spec.signature == base.signature
        || version(&spec.version).is_ok_and(|v| version(&base.version).is_ok_and(|b| v > b))
}
fn verified(pack: &Pack, index: usize) -> Result<(), String> {
    let (id, _, paths) = PACKS[index];
    verify(&pack.spec, id, paths)?;
    let baseline: Catalog = serde_json::from_str(BUILTIN).map_err(error)?;
    if !at_least(&pack.spec, &baseline.modules[index])
        || !compatible(&pack.spec)
        || pack.contents.len() != paths.len()
    {
        return Err("Módulo incompatível ou incompleto.".into());
    }
    for (f, body) in pack.spec.files.iter().zip(&pack.contents) {
        check(f, body)?
    }
    Ok(())
}
pub(crate) fn read(path: &Path, max: u64) -> Result<String, String> {
    let mut s = String::new();
    fs::File::open(path)
        .map_err(error)?
        .take(max + 1)
        .read_to_string(&mut s)
        .map_err(error)?;
    if s.len() as u64 > max {
        return Err("Arquivo excede o limite.".into());
    }
    Ok(s)
}
pub(crate) fn write(path: &Path, data: &[u8]) -> Result<(), String> {
    fs::create_dir_all(path.parent().unwrap()).map_err(error)?;
    let tmp = path.with_file_name(uuid::Uuid::new_v4().to_string());
    let mut file = fs::File::create_new(&tmp).map_err(error)?;
    let result = file.write_all(data).and_then(|_| file.sync_all());
    drop(file);
    let result = result.and_then(|_| fs::rename(&tmp, path));
    if result.is_err() {
        let _ = fs::remove_file(tmp);
    }
    result.map_err(error)
}
fn state_file(index: usize) -> Result<PathBuf, String> {
    Ok(root()?.join(format!("{}.json", PACKS[index].0)))
}
fn state(index: usize) -> Result<State, String> {
    let path = state_file(index)?;
    if !path.try_exists().map_err(error)? {
        return Ok(State::default());
    }
    serde_json::from_str(&read(&path, 48 * 1024 * 1024)?).map_err(error)
}
fn current(index: usize) -> Result<Option<Pack>, String> {
    let state = state(index)?;
    if let Some(active) = &state.active {
        verified(active, index)?;
    }
    Ok(state.active)
}
pub(crate) fn module(id: &str) -> Option<std::collections::HashMap<String, String>> {
    let i = PACKS.iter().position(|p| p.0 == id)?;
    let pack = current(i).ok()??;
    Some(
        pack.spec
            .files
            .into_iter()
            .map(|f| f.path)
            .zip(pack.contents)
            .collect(),
    )
}

fn download(client: &reqwest::blocking::Client, path: &str, max: usize) -> Result<String, String> {
    let response = client
        .get(format!("{BASE}{path}"))
        .send()
        .map_err(error)?
        .error_for_status()
        .map_err(error)?;
    response_text(response, max)
}

fn response_text(response: reqwest::blocking::Response, max: usize) -> Result<String, String> {
    let mut data = String::new();
    response
        .take((max * 2 + 1) as u64)
        .read_to_string(&mut data)
        .map_err(error)?;
    let data = data.replace("\r\n", "\n");
    if data.len() > max {
        return Err("Download maior que o esperado.".into());
    }
    Ok(data)
}
fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(error)
}
pub(crate) fn bundled_components() -> &'static [crate::native::components::Release] {
    static ENTRIES: OnceLock<Vec<crate::native::components::Release>> = OnceLock::new();
    ENTRIES.get_or_init(|| parse(BUILTIN).map(|c| c.components).unwrap_or_default())
}

pub(crate) fn component_catalog() -> Vec<crate::native::components::Release> {
    let mut entries = bundled_components().to_vec();
    if let Some(remote) = cached() {
        if crate::native::components::check_upgrade(&entries, &remote.components).is_ok() {
            entries = remote.components;
        }
    }
    entries
}

fn cached() -> Option<Catalog> {
    parse(&read(&root().ok()?.join("catalog.json"), 65536).ok()?).ok()
}
#[derive(Default)]
struct PollState {
    last: Option<std::time::Instant>,
    etag: Option<reqwest::header::HeaderValue>,
    client: Option<reqwest::blocking::Client>,
}

// Keep network latency out of the installation lock.
fn refresh(manual: bool) -> Result<bool, String> {
    static POLL: OnceLock<Mutex<PollState>> = OnceLock::new();
    let mut state = POLL
        .get_or_init(Default::default)
        .try_lock()
        .map_err(|_| "Consulta de motores em andamento.")?;
    // The UI owns the 20 s cadence. Debounce duplicate calls without skipping
    // a full cycle for a timer that fires a few milliseconds early.
    if state
        .last
        .is_some_and(|t| t.elapsed() < Duration::from_secs(2))
    {
        if manual {
            return Err("Aguarde um instante antes de consultar novamente.".into());
        }
        return Ok(false);
    }
    state.last = Some(std::time::Instant::now());
    if state.client.is_none() {
        state.client = Some(client()?);
    }
    let path = root()?.join("catalog.json");
    let mut req = state
        .client
        .as_ref()
        .unwrap()
        .get(format!("{BASE}latest.json"))
        .timeout(Duration::from_secs(12));
    if let Some(tag) = state.etag.as_ref().filter(|_| path.is_file()) {
        req = req.header(reqwest::header::IF_NONE_MATCH, tag.clone());
    }
    let response = req
        .send()
        .map_err(error)?
        .error_for_status()
        .map_err(error)?;
    if response.status() == reqwest::StatusCode::NOT_MODIFIED {
        return Ok(false);
    }
    let tag = response.headers().get(reqwest::header::ETAG).cloned();
    let text = response_text(response, 65536)?;
    if read(&path, 65536).ok().as_deref() == Some(text.as_str()) && cached().is_some() {
        state.etag = tag;
        return Ok(false);
    }
    let new = parse(&text)?;
    let builtin = parse(BUILTIN)?;
    crate::native::components::check_upgrade(&builtin.components, &new.components)?;
    let last = cached().unwrap_or(builtin);
    for (spec, old) in new.modules.iter().zip(&last.modules) {
        if version(&spec.version)? < version(&old.version)?
            || (spec.version == old.version && spec.signature != old.signature)
        {
            return Err("O catálogo recebido é anterior ou conflitante.".into());
        }
    }
    crate::native::components::check_upgrade(&last.components, &new.components)?;
    write(&path, text.as_bytes())?;
    state.etag = tag;
    Ok(true)
}

fn status() -> Result<Vec<Value>, String> {
    let base = parse(BUILTIN)?;
    let remote = cached();
    let mut list = Vec::new();
    for (i, (id, name, _)) in PACKS.iter().enumerate() {
        let local = state(i);
        let broken = local.is_err()
            || local
                .as_ref()
                .ok()
                .and_then(|s| s.active.as_ref())
                .is_some_and(|p| verified(p, i).is_err());
        let local = local.unwrap_or_default();
        let active = local.active.as_ref().filter(|_| !broken);
        let prev = local.previous.as_ref().filter(|p| verified(p, i).is_ok());
        let spec = active.map(|p| &p.spec).unwrap_or(&base.modules[i]);
        let next = remote
            .as_ref()
            .map(|c| &c.modules[i])
            .filter(|s| at_least(s, spec));
        let total = |s: &Spec| s.files.iter().map(|f| f.size).sum::<usize>();
        list.push(
            json!({"id":id,"engine":name,"version":spec.version,"bundled":base.modules[i].version,
            "separate":separate(name),"installed":active.is_some(),"broken":broken,"size":total(spec),
            "changelog":remote.as_ref().and_then(|c| c.changelogs.get(*id))
                .or_else(||base.changelogs.get(*id)),
            "previous":prev.map(|p|&p.spec.version),"available":next.map(|s|&s.version),
            "required":next.filter(|s|!compatible(s)).map(|s|&s.min_app),
            "update":next.is_some_and(|s|compatible(s)&&s.signature!=spec.signature),
            "bytes":next.map(total)}),
        )
    }
    Ok(list)
}

fn separate(engine: &str) -> bool {
    matches!(engine, "Godot" | "RPG Maker")
}

fn script_index(engine: &str) -> Option<usize> {
    PACKS.iter().position(|p| p.1 == engine)
}

pub(crate) fn pending_script(engine: &str) -> Option<u64> {
    if !separate(engine) { return None; }
    let i = script_index(engine)?;
    if matches!(current(i), Ok(Some(_))) { return None; }
    let catalog = cached().or_else(|| parse(BUILTIN).ok())?;
    Some(catalog.modules[i].files.iter().map(|f| f.size as u64).sum())
}

pub(crate) fn script_info(engine: &str) -> Result<(PathBuf, bool), String> {
    let index = PACKS
        .iter()
        .position(|p| p.1 == engine)
        .ok_or("Motor desconhecido.")?;
    let path = state_file(index)?;
    let broken = match state(index) {
        Err(_) => true,
        Ok(s) => s
            .active
            .iter()
            .chain(s.previous.iter())
            .any(|p| verified(p, index).is_err()),
    };
    Ok((path, broken))
}

pub(crate) fn ensure_script(engine: &str, repair: bool) -> Result<(), String> {
    let id = PACKS
        .iter()
        .find(|p| p.1 == engine)
        .ok_or("Motor desconhecido.")?
        .0;
    if pending_script(engine).is_some() || (repair && script_info(engine)?.1) {
        if cached().is_none() {
            refresh(false)?;
        }
        change(id, "repair")?;
    }
    Ok(())
}

fn change(id: &str, action: &str) -> Result<(), String> {
    let index = PACKS
        .iter()
        .position(|p| p.0 == id)
        .ok_or("Motor desconhecido.")?;
    let mut local = state(index).unwrap_or_default();
    let valid = |p: &Pack| verified(p, index).is_ok();
    local.active = local.active.filter(valid);
    local.previous = local.previous.filter(valid);
    match action {
        "remove" => local = State::default(),
        "rollback" => {
            if local.previous.is_none() {
                return Err("Sem versão anterior válida.".into());
            }
            std::mem::swap(&mut local.active, &mut local.previous);
        }
        "install" | "repair" => {
            let spec = cached()
                .ok_or("Consulte o catálogo oficial primeiro.")?
                .modules
                .remove(index);
            if !compatible(&spec) {
                return Err(format!("Requer SFTranslator {}.", spec.min_app));
            }
            if !at_least(&spec, &parse(BUILTIN)?.modules[index])
                || local
                    .active
                    .as_ref()
                    .is_some_and(|a| !at_least(&spec, &a.spec))
            {
                return Err("Atualização anterior à versão instalada.".into());
            }
            let client = client()?;
            let mut contents = Vec::new();
            for (n, f) in spec.files.iter().enumerate() {
                if let Some(p) = local
                    .active
                    .as_ref()
                    .filter(|p| action == "install" && p.spec.files[n].sha256 == f.sha256)
                {
                    contents.push(p.contents[n].clone());
                } else {
                    let body = download(&client, &f.path, f.size)?;
                    check(f, &body)?;
                    contents.push(body);
                }
            }
            let next = Pack { spec, contents };
            verified(&next, index)?;
            if local
                .active
                .as_ref()
                .is_some_and(|p| p.spec.signature != next.spec.signature)
            {
                local.previous = local.active.take();
            }
            local.active = Some(next);
        }
        _ => return Err("Ação inválida.".into()),
    }
    // No lock during network I/O. Serialize activation against launch_game.
    let _db = crate::library::DB.lock().unwrap();
    if crate::session::game_is_running() {
        return Err("Encerre as sessões antes de trocar módulos.".into());
    }
    let path = state_file(index)?;
    if action == "remove" {
        if path.try_exists().map_err(error)? {
            fs::remove_file(path).map_err(error)?;
        }
        return Ok(());
    }
    let bytes = serde_json::to_vec(&local).map_err(error)?;
    if bytes.len() > 48 * 1024 * 1024 {
        return Err("Pacote excede o tamanho permitido.".into());
    }
    write(&path, &bytes)
}

#[tauri::command]
pub async fn engine_modules(action: String, id: Option<String>) -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if action == "list" {
            return status();
        }
        if matches!(action.as_str(), "refresh" | "auto" | "poll") {
            let changed = refresh(action == "refresh")?;
            if action == "poll" && !changed {
                return Ok(Vec::new());
            }
        } else {
            let _lock = JOB
                .try_lock()
                .map_err(|_| "Já existe uma operação em andamento.")?;
            change(id.as_deref().ok_or("Escolha um motor.")?, &action)?;
        }
        status()
    })
    .await
    .map_err(error)?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_sources_and_rejects_changes() {
        let catalog = parse(BUILTIN).unwrap();
        for (i, spec) in catalog.modules.into_iter().enumerate() {
            let contents = spec
                .files
                .iter()
                .map(|f| {
                    fs::read_to_string(
                        Path::new(env!("CARGO_MANIFEST_DIR"))
                            .join("../engines")
                            .join(&f.path),
                    )
                    .unwrap()
                    .replace("\r\n", "\n")
                })
                .collect();
            let mut p = Pack { spec, contents };
            verified(&p, i).unwrap();
            p.contents[0].push('!');
            assert!(verified(&p, i).is_err());
            p.contents[0].pop();
            p.spec.version = "99.0.0".to_string();
            assert!(verified(&p, i).is_err());
            p.spec.files[0].path = "../wrong".into();
            assert!(verified(&p, i).is_err());
        }
    }
}
