use std::{
    fs,
    path::{Path, PathBuf},
};

fn has_packaged_content(root: &Path) -> bool {
    fs::read_dir(root.join("Content/Paks")).is_ok_and(|entries| {
        entries.flatten().any(|entry| {
            entry.path().extension().is_some_and(|extension| {
                extension.eq_ignore_ascii_case("pak") || extension.eq_ignore_ascii_case("utoc")
            })
        })
    })
}

pub(super) fn packaged_root(executable: &Path) -> Option<PathBuf> {
    let parent = executable.parent()?;
    let stem = executable.file_stem()?.to_str()?;
    let project = stem.strip_suffix("-Win64-Shipping").unwrap_or(stem);
    // Launchers live beside <Project>/Content/Paks; shipping binaries live three levels below it.
    if has_packaged_content(&parent.join(project)) {
        return Some(parent.join(project));
    }
    for candidate in parent.ancestors().take(4) {
        if has_packaged_content(candidate) {
            return Some(candidate.to_path_buf());
        }
    }
    None
}

// Require a packaged x64 Shipping binary. A custom project may use a different target name.
pub(super) fn shipping(executable: &Path) -> Option<PathBuf> {
    let project = packaged_root(executable)?;
    let name = project.file_name()?.to_str()?;
    let bin = project.join("Binaries/Win64");
    let standard = bin.join(format!("{name}-Win64-Shipping.exe"));
    let launcher = project.parent()?.join(format!("{name}.exe"));
    let shipping = if standard.is_file() {
        standard
    } else {
        let mut candidates = fs::read_dir(&bin)
            .ok()?
            .flatten()
            .map(|entry| entry.path())
            .filter(|p| {
                p.is_file()
                    && p.file_name().is_some_and(|file| {
                        file.to_string_lossy()
                            .to_ascii_lowercase()
                            .ends_with("-win64-shipping.exe")
                    })
            });
        let only = candidates.next()?;
        if candidates.next().is_some() {
            return None;
        }
        only
    };
    if executable != shipping && executable != launcher {
        return None;
    }
    for folder in [project.parent()?, &project, &bin] {
        if [
            "EasyAntiCheat",
            "EasyAntiCheat_EOS",
            "start_protected_game.exe",
            "BattlEye",
            "BEService.exe",
            "EasyAntiCheat_EOS_Setup.exe",
        ]
        .iter()
        .any(|name| folder.join(name).exists())
        {
            return None;
        }
    }
    (crate::pe_architecture(&shipping).as_deref() == Some("x64")).then_some(shipping)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_launcher_and_shipping_binary_only_with_packaged_content() {
        let root =
            std::env::temp_dir().join(format!("sftranslator-unreal-{}", uuid::Uuid::new_v4()));
        let project = root.join("Example");
        fs::create_dir_all(project.join("Binaries/Win64")).unwrap();
        fs::create_dir_all(project.join("Content/Paks")).unwrap();
        let launcher = root.join("Example.exe");
        let shipping = project.join("Binaries/Win64/Example-Win64-Shipping.exe");
        fs::write(&launcher, b"fixture").unwrap();
        fs::write(&shipping, b"fixture").unwrap();
        assert!(packaged_root(&launcher).is_none());
        fs::write(
            project.join("Content/Paks/Example-Windows.utoc"),
            b"fixture",
        )
        .unwrap();
        assert_eq!(packaged_root(&launcher), Some(project.clone()));
        assert_eq!(packaged_root(&shipping), Some(project));
        assert!(super::shipping(&launcher).is_none());
        let mut pe = [0u8; 70];
        pe[..2].copy_from_slice(b"MZ");
        pe[60] = 64;
        pe[64..].copy_from_slice(b"PE\0\0\x64\x86");
        fs::write(&shipping, pe).unwrap();
        assert_eq!(super::shipping(&launcher), Some(shipping.clone()));
        assert_eq!(super::shipping(&shipping), Some(shipping.clone()));
        assert!(super::shipping(&shipping.with_file_name("Unrelated.exe")).is_none());
        let alternate = shipping.with_file_name("Alternate-Win64-Shipping.exe");
        fs::rename(&shipping, &alternate).unwrap();
        assert_eq!(super::shipping(&launcher), Some(alternate.clone()));
        assert_eq!(super::shipping(&alternate), Some(alternate.clone()));
        fs::create_dir(root.join("EasyAntiCheat")).unwrap();
        assert!(super::shipping(&launcher).is_none());
        fs::remove_dir_all(root).unwrap();
    }
}
