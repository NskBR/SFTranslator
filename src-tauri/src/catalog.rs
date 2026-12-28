use serde_json::Value;
use std::{collections::BTreeMap, fs, path::Path};

// Snapshot of https://raw.githubusercontent.com/argosopentech/argospm-index/main/index.json
// Bundled so a fresh installation can offer downloads without a pre-existing cache.
const BUNDLED_INDEX: &str = include_str!("../resources/argos-index.json");

pub fn pair_id(value: &Value) -> Option<String> {
    let from = value.get("from_code")?.as_str()?;
    let to = value.get("to_code")?.as_str()?;
    if from.is_empty() || to.is_empty() {
        return None;
    }
    Some(format!("{from}-{to}"))
}

pub fn load_catalog(root: &Path) -> Vec<Value> {
    let bundled: Vec<Value> =
        serde_json::from_str(BUNDLED_INDEX).expect("Bundled Argos catalog must be valid JSON");
    let local: Vec<Value> = fs::read(root.join("index.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    let mut pairs = BTreeMap::new();
    for value in bundled.into_iter().chain(local) {
        if let Some(id) = pair_id(&value) {
            if value["links"].as_array().is_some_and(|links| {
                links
                    .iter()
                    .any(|link| link.as_str().is_some_and(|url| url.starts_with("https://")))
            }) {
                pairs.insert(id, value);
            }
        }
    }
    pairs.into_values().collect()
}

pub fn valid_model(path: &Path) -> bool {
    fs::metadata(path.join("model/model.bin")).is_ok_and(|m| m.is_file() && m.len() > 0)
}

pub fn package_status(
    root: &Path,
) -> (BTreeMap<String, Value>, std::collections::BTreeSet<String>) {
    let mut installed = BTreeMap::new();
    let mut failed = std::collections::BTreeSet::new();
    for entry in fs::read_dir(root.join("packages"))
        .into_iter()
        .flatten()
        .flatten()
    {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let metadata = fs::read(path.join("metadata.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok());
        if let Some((id, value)) = metadata.and_then(|v| pair_id(&v).map(|id| (id, v))) {
            if valid_model(&path) {
                installed.insert(id, value);
            } else {
                failed.insert(id);
            }
        } else if let Some((pair, _)) = name
            .strip_prefix("translate-")
            .and_then(|n| n.rsplit_once('-'))
        {
            failed.insert(pair.replace('_', "-"));
        }
    }
    failed.retain(|id| !installed.contains_key(id));
    (installed, failed)
}

pub fn installed_packages(root: &Path) -> BTreeMap<String, Value> {
    package_status(root).0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fresh_install_has_downloadable_flows() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let catalog = load_catalog(&root);
        assert!(catalog.len() > 50);
        assert!(catalog
            .iter()
            .any(|value| pair_id(value).as_deref() == Some("en-pt")));
        assert!(installed_packages(&root).is_empty());
    }

    #[test]
    fn corrupt_index_preserves_catalog_and_installed_packages() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let package = root.join("packages/custom");
        fs::create_dir_all(&package).unwrap();
        fs::write(root.join("index.json"), b"invalid").unwrap();
        fs::write(
            package.join("metadata.json"),
            br#"{"from_code":"xx","to_code":"yy","package_version":"1"}"#,
        )
        .unwrap();
        let staging = root.join("packages/.download-en-pt");
        fs::create_dir_all(&staging).unwrap();
        fs::write(
            staging.join("metadata.json"),
            br#"{"from_code":"en","to_code":"pt"}"#,
        )
        .unwrap();
        assert!(!load_catalog(&root).is_empty());
        assert!(package_status(&root).1.contains("xx-yy"));
        fs::create_dir_all(package.join("model")).unwrap();
        fs::write(package.join("model/model.bin"), b"fixture").unwrap();
        let installed = installed_packages(&root);
        assert_eq!(installed.len(), 1);
        assert!(installed.contains_key("xx-yy"));
        fs::remove_dir_all(root).unwrap();
    }
}
