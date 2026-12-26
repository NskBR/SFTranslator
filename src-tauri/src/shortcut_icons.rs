use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
};
use windows::{
    core::{Interface, GUID, HSTRING},
    Win32::{
        Storage::EnhancedStorage::PKEY_AppUserModel_ID,
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistFile,
            CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STGM_READ, STGM_READWRITE,
        },
        UI::Shell::{
            FOLDERID_Desktop, FOLDERID_Programs, FOLDERID_UserPinned, IShellLinkW,
            PropertiesSystem::IPropertyStore, SHChangeNotify, SHGetKnownFolderPath, ShellLink,
            KF_FLAG_DEFAULT, SHCNE_ASSOCCHANGED, SHCNE_UPDATEITEM, SHCNF_IDLIST, SHCNF_PATHW,
        },
    },
};
const SIZES: [u32; 9] = [16, 20, 24, 32, 40, 48, 64, 128, 256];
fn encode(data: &[u8]) -> anyhow::Result<Vec<u8>> {
    let mut dir = ico::IconDir::new(ico::ResourceType::Icon);
    let mut rest = data;
    for n in SIZES {
        let len = (n * n * 4) as usize;
        anyhow::ensure!(rest.len() >= len, "Missing icon pixels");
        let (frame, next) = rest.split_at(len);
        rest = next;
        dir.add_entry(ico::IconDirEntry::encode(&ico::IconImage::from_rgba_data(
            n,
            n,
            frame.to_vec(),
        ))?);
    }
    anyhow::ensure!(rest.is_empty(), "Unexpected icon pixels");
    let mut out = Vec::new();
    dir.write(&mut out)?;
    Ok(out)
}

fn known(id: GUID) -> windows::core::Result<PathBuf> {
    unsafe {
        let ptr = SHGetKnownFolderPath(&id, KF_FLAG_DEFAULT, None)?;
        let path = ptr.to_hstring();
        CoTaskMemFree(Some(ptr.0.cast()));
        Ok(PathBuf::from(path.to_os_string()))
    }
}
fn string(buf: &[u16]) -> String {
    String::from_utf16_lossy(&buf[..buf.iter().position(|v| *v == 0).unwrap_or(buf.len())])
}
fn update(path: &Path, exe: &Path, icon: &Path) -> anyhow::Result<bool> {
    update_link(path, exe, icon, false)
}
fn update_link(path: &Path, exe: &Path, icon: &Path, writable: bool) -> anyhow::Result<bool> {
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let file: IPersistFile = link.cast()?;
        let name = HSTRING::from(path.as_os_str());
        file.Load(&name, if writable { STGM_READWRITE } else { STGM_READ })?;
        let store: IPropertyStore = link.cast()?;
        let id = store.GetValue(&PKEY_AppUserModel_ID)?.to_string();
        if id != "com.uat.desktop" && id != "com.uat.desktop.window" {
            return Ok(false);
        }
        let mut b = vec![0u16; 32768];
        link.GetPath(&mut b, std::ptr::null_mut(), 4)?;
        if !string(&b).eq_ignore_ascii_case(&exe.to_string_lossy()) {
            return Ok(false);
        }
        b.fill(0);
        link.GetArguments(&mut b)?;
        if b[0] != 0 {
            return Ok(false);
        }
        let mut index = 0;
        b.fill(0);
        link.GetIconLocation(&mut b, &mut index)?;
        let legacy = id.ends_with(".window");
        if !legacy && index == 0 && Path::new(&string(&b)) == icon {
            return Ok(false);
        }
        if legacy {
            // IPropertyStore rejects SetValue on links loaded with STGM_READ.
            // Only request write access for a verified legacy link, then revalidate.
            if !writable {
                drop(store);
                drop(file);
                drop(link);
                return update_link(path, exe, icon, true);
            }
            super::write_identity(&store, super::TASKBAR_WINDOW_ID)?;
            store.Commit()?;
        }
        link.SetIconLocation(&HSTRING::from(icon.as_os_str()), 0)?;
        file.Save(&name, true)?;
        SHChangeNotify(
            SHCNE_UPDATEITEM,
            SHCNF_PATHW,
            Some(name.as_ptr().cast()),
            None,
        );
        Ok(true)
    }
}
struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() }
    }
}

pub(super) fn sync(root: PathBuf, data: &[u8]) -> anyhow::Result<()> {
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
    }
    let _guard = Apartment;
    let exe = std::env::current_exe()?;
    let bytes = encode(data)?;
    let icon = root.join(format!("{:x}.ico", Sha256::digest(&bytes)));
    fs::create_dir_all(&root)?;
    if fs::read(&icon).ok().as_ref() != Some(&bytes) {
        let tmp = icon.with_extension("tmp");
        fs::write(&tmp, &bytes)?;
        fs::rename(tmp, &icon)?;
    }
    let mut changed = false;
    let mut errors = Vec::new();
    for folder in [FOLDERID_Desktop, FOLDERID_Programs, FOLDERID_UserPinned] {
        let mut dir = match known(folder) {
            Ok(d) => d,
            Err(e) => {
                errors.push(e.to_string());
                continue;
            }
        };
        if folder == FOLDERID_UserPinned {
            dir.push("TaskBar");
        }
        if !dir.exists() {
            continue;
        }
        let entries = match fs::read_dir(dir) {
            Ok(v) => v,
            Err(e) => {
                errors.push(e.to_string());
                continue;
            }
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path
                .extension()
                .is_some_and(|x| x.eq_ignore_ascii_case("lnk"))
                || !entry.file_type().is_ok_and(|f| f.is_file())
            {
                continue;
            }
            match update(&path, &exe, &icon) {
                Ok(saved) => changed |= saved,
                Err(e) => errors.push(format!("{}: {e}", path.display())),
            }
        }
    }
    // Same batch notification as Firefox. Never refresh when nothing changed.
    if changed {
        unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) }
    }
    anyhow::ensure!(errors.is_empty(), "{}", errors.join("; "));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn updates_only_matching_shortcut_once() -> anyhow::Result<()> {
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        }
        let _guard = Apartment;
        let exe = std::env::current_exe()?;
        let dir = std::env::temp_dir().join(format!("sf-link-test-{}", std::process::id()));
        fs::create_dir_all(&dir)?;
        let path = dir.join("Test.lnk");
        let icon = dir.join("Test.ico");
        fs::write(&icon, include_bytes!("../icons/icon.ico"))?;
        unsafe {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
            link.SetPath(&HSTRING::from(exe.as_os_str()))?;
            let file: IPersistFile = link.cast()?;
            let store: IPropertyStore = link.cast()?;
            super::super::write_identity(&store, windows::core::w!("com.uat.desktop.window"))?;
            store.Commit()?;
            file.Save(&HSTRING::from(path.as_os_str()), true)?;
        }
        assert!(!update(&path, &dir.join("other.exe"), &icon)?);
        assert!(update(&path, &exe, &icon)?);
        assert!(!update(&path, &exe, &icon)?);
        fs::remove_file(path)?;
        fs::remove_file(icon)?;
        fs::remove_dir(dir)?;
        Ok(())
    }
    #[test]
    fn icon_roundtrip() {
        let len = SIZES.iter().map(|n| n * n * 4).sum::<u32>() as usize;
        assert!(encode(&[0; 4]).is_err());
        let bytes = encode(&vec![128; len]).unwrap();
        let dir = ico::IconDir::read(std::io::Cursor::new(bytes)).unwrap();
        assert_eq!(
            dir.entries().iter().map(|e| e.width()).collect::<Vec<_>>(),
            SIZES
        );
    }
}
