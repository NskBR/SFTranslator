use std::{
    fs,
    hash::{Hash, Hasher},
    io::{self, Read},
    path::{Path, PathBuf},
};

pub fn matches_fault(line: &str) -> bool {
    let l = line.to_ascii_lowercase();
    l.contains("· coreclr.dll (") && l.contains("exceção 0xc0000005 ")
}

pub fn key(exe: &Path) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    exe.hash(&mut h);
    for file in [
        exe.to_path_buf(),
        exe.with_file_name("GameAssembly.dll"),
        exe.with_file_name("BepInEx/core/BepInEx.Unity.IL2CPP.dll"),
    ] {
        if let Ok(meta) = fs::metadata(file) {
            meta.len().hash(&mut h);
            meta.modified().ok().hash(&mut h);
        }
    }
    format!("Unity IL2CPP {:016x}", h.finish())
}

// Old "auto" preferences must never opt users into a fix.
pub fn launch_mode(requested: &str) -> &'static str {
    match requested {
        "scene" => "scene",
        "minimal" => "minimal",
        "reduced" => "reduced",
        _ => "standard",
    }
}

pub fn suggestion(event: &str, used: &str, supports_scene: bool) -> Option<&'static str> {
    if !matches_fault(event) {
        return None;
    }
    match used {
        "scene" => None,
        _ if supports_scene => Some("scene"),
        "standard" => Some("reduced"),
        "reduced" => Some("minimal"),
        _ => None,
    }
}

fn changes(mode: &str) -> Vec<(&'static str, &'static str, &'static str)> {
    let mut fields = vec![
        ("Service", "FallbackEndpoint", ""),
        ("TextFrameworks", "EnableNGUI", "False"),
        ("TextFrameworks", "EnableFairyGUI", "False"),
        ("TextFrameworks", "EnableUIElements", "False"),
        ("TextFrameworks", "EnableIMGUI", "False"),
        ("Behaviour", "EnableUIResizing", "False"),
        ("Behaviour", "EnableTranslationScoping", "False"),
    ];
    if mode == "minimal" {
        fields.push(("TextFrameworks", "EnableTextMeshPro", "False"));
    }
    fields
}

pub(crate) fn set(text: &mut Vec<String>, section: &str, key: &str, value: Option<&str>) {
    let title = format!("[{section}]");
    let pos = text
        .iter()
        .position(|s| s.trim().eq_ignore_ascii_case(&title));
    if pos.is_none() && value.is_none() {
        return;
    }
    let start = pos.unwrap_or_else(|| {
        text.push(title);
        text.len() - 1
    }) + 1;
    let end = (start..text.len())
        .find(|&i| text[i].trim().starts_with('['))
        .unwrap_or(text.len());
    let idx = (start..end).find(|&i| {
        text[i]
            .split_once('=')
            .is_some_and(|(k, _)| k.trim().eq_ignore_ascii_case(key))
    });
    if let Some(i) = idx {
        text.remove(i);
    }
    if let Some(v) = value {
        text.insert(idx.unwrap_or(end), format!("{key}={v}"));
    }
}
fn render(current: &str, mode: &str, restore: Option<&str>) -> String {
    let bom = if current.starts_with('\u{feff}') {
        "\u{feff}"
    } else {
        ""
    };
    let mut lines: Vec<_> = current
        .trim_start_matches('\u{feff}')
        .lines()
        .map(str::to_owned)
        .collect();
    for (section, k, v) in changes(mode) {
        let val = if let Some(old) = restore {
            let mut inside = false;
            old.trim_start_matches('\u{feff}').lines().find_map(|line| {
                if line.trim().starts_with('[') {
                    inside = line.trim().eq_ignore_ascii_case(&format!("[{section}]"));
                }
                let (key, value) = line.split_once('=')?;
                (inside && key.trim().eq_ignore_ascii_case(k)).then_some(value)
            })
        } else {
            Some(v)
        };
        set(&mut lines, section, k, val);
    }
    let nl = if current.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    format!("{bom}{}{nl}", lines.join(nl))
}
const SCENE_SAFE: &[u8] = include_bytes!("../../engines/uat-unity/compat/XUnity.NoSceneScan.dll");
const ORIGINAL_SHA: &str = "fe4f909b8c1720d9a63e8d1aed1438aeb44abc908465f38f08f40d17fad4872a";
fn official(bytes: &[u8]) -> bool {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(bytes)) == ORIGINAL_SHA
}

pub struct Profile {
    plugin: PathBuf,
    saved_plugin: PathBuf,
    ini: PathBuf,
    backup: PathBuf,
}
impl Profile {
    pub fn new(root: &Path) -> Self {
        Self {
            plugin: root.join(
                "BepInEx/plugins/XUnity.AutoTranslator/XUnity.AutoTranslator.Plugin.Core.dll",
            ),
            saved_plugin: root.join("uat-unity/XUnity-5.6.1-scene.original"),
            ini: root.join("BepInEx/config/AutoTranslatorConfig.ini"),
            backup: root.join("uat-unity/compatibility-session.ini"),
        }
    }
    pub fn scene_compatible(&self, exe: &Path) -> bool {
        let Some(stem) = exe.file_stem() else {
            return false;
        };
        let mut data = stem.to_owned();
        data.push("_Data");
        let mut header = [0; 8];
        let path = exe
            .with_file_name(data)
            .join("il2cpp_data/Metadata/global-metadata.dat");
        fs::File::open(path)
            .and_then(|mut f| f.read_exact(&mut header))
            .is_ok()
            && header == [0xaf, 0x1b, 0xb1, 0xfa, 108, 0, 0, 0]
            && fs::read(&self.plugin).is_ok_and(|bytes| official(&bytes))
    }

    fn restore_plugin(&self) -> io::Result<()> {
        if !self.saved_plugin.try_exists()? {
            return Ok(());
        }
        let original = fs::read(&self.saved_plugin)?;
        if !official(&original) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "Backup XUnity não reconhecido",
            ));
        }
        let current = fs::read(&self.plugin)?;
        if current == SCENE_SAFE {
            replace(&self.plugin, &original)?;
        } else if current != original {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "XUnity alterado externamente. Backup preservado.",
            ));
        }
        fs::remove_file(&self.saved_plugin)
    }
    pub fn restore(&self) -> io::Result<()> {
        self.restore_plugin()?;
        if !self.backup.try_exists()? {
            return Ok(());
        }
        let backup = fs::read_to_string(&self.backup)?;
        let (mode, old) = backup
            .split_once('\n')
            .filter(|(m, _)| matches!(*m, "minimal" | "reduced"))
            .ok_or(io::ErrorKind::InvalidData)?;
        let current = fs::read_to_string(&self.ini)?;
        let restored = if current == render(old, mode, None) {
            old.to_owned()
        } else {
            render(&current, mode, Some(old))
        };
        replace(&self.ini, &restored)?;
        fs::remove_file(&self.backup)
    }
    pub fn apply(&self, mode: &str) -> io::Result<()> {
        if mode == "scene" {
            let original = fs::read(&self.plugin)?;
            if !official(&original) || self.saved_plugin.try_exists()? {
                return Err(io::ErrorKind::InvalidData.into());
            }
            replace(&self.saved_plugin, &original)?;
            return replace(&self.plugin, SCENE_SAFE);
        }
        if mode == "standard" {
            return Ok(());
        }
        let mut old = String::new();
        fs::File::open(&self.ini)?.read_to_string(&mut old)?;
        replace(&self.backup, &format!("{mode}\n{old}"))?;
        replace(&self.ini, &render(&old, mode, None))
    }
}
impl Drop for Profile {
    fn drop(&mut self) {
        if let Err(e) = self.restore() {
            eprintln!("Restaurando XUnity: {e}");
        }
    }
}

fn replace(path: &Path, data: impl AsRef<[u8]>) -> io::Result<()> {
    use std::io::Write;
    let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut f = fs::File::create_new(&tmp)?;
    let r = f.write_all(data.as_ref()).and_then(|_| f.sync_all());
    drop(f);
    let r = r.and_then(|_| fs::rename(&tmp, path));
    if r.is_err() {
        let _ = fs::remove_file(tmp);
    }
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn profiles_are_reversible() {
        let old="\u{feff}[Service]\r\nFallbackEndpoint=GoogleTranslateV2\r\n[TextFrameworks]\r\nEnableNGUI=True\r\nEnableTextMeshPro=True\r\n[Behaviour]\r\nEnableTranslationScoping=True\r\n";
        for mode in ["reduced", "minimal"] {
            let text = render(old, mode, None);
            assert!(text.contains("EnableNGUI=False"));
            assert_eq!(text.contains("EnableTextMeshPro=False"), mode == "minimal");
            assert_eq!(render(&text, mode, Some(old)), old);
        }
    }
    #[test]
    fn suggestions_require_consent() {
        let event =
            "Windows · evento 1000 · coreclr.dll (6) · exceção 0xc0000005 · deslocamento 0x01";
        assert_eq!(launch_mode("auto"), "standard");
        assert_eq!(launch_mode("standard"), "standard");
        assert_eq!(launch_mode("scene"), "scene");
        assert_eq!(suggestion(event, "standard", true), Some("scene"));
        assert_eq!(suggestion(event, "minimal", true), Some("scene"));
        assert_eq!(suggestion(event, "scene", true), None);
        assert_eq!(suggestion(event, "standard", false), Some("reduced"));
        assert_eq!(suggestion(event, "reduced", false), Some("minimal"));
        assert_eq!(suggestion(event, "minimal", false), None);
        assert_eq!(suggestion("outra falha", "standard", true), None);
    }
}
