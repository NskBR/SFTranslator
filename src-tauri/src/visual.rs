use serde_json::Value;
use tauri::Manager;
pub fn validate(value: &Value) -> Result<(), String> {
    if !value.is_object() || value.to_string().len() > 32768 {
        return Err("Configuração visual inválida.".into());
    }
    for (key, min, max) in [("scale", 0.8, 1.5)] {
        if value.get(key).is_some_and(|v| {
            v.as_f64()
                .is_none_or(|n| !n.is_finite() || n < min || n > max)
        }) {
            return Err("Escala inválida.".into());
        }
    }
    for (key, allowed) in [
        (
            "layout",
            &["left", "right", "top", "bottom", "titlebar"][..],
        ),
        ("skin", &["modern", "classic98"][..]),
        ("icons", &["normal", "solid"][..]),
        (
            "scrollbar",
            &["default", "thin", "rounded", "accent", "glow", "hidden"][..],
        ),
    ] {
        if value
            .get(key)
            .is_some_and(|v| v.as_str().is_none_or(|s| !allowed.contains(&s)))
        {
            return Err(format!("Preferência visual inválida: {key}"));
        }
    }
    Ok(())
}
#[cfg(windows)]
#[path = "shortcut_icons.rs"]
mod shortcut_icons;

#[tauri::command]
pub async fn sync_saved_brand(
    window: tauri::WebviewWindow,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        if window.label() != "main" || cfg!(debug_assertions) {
            return Ok(());
        }
        let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
            return Err("Expected icon frames".into());
        };
        let data = data.clone();
        let root = window
            .path()
            .app_local_data_dir()
            .map_err(|e| e.to_string())?
            .join("shortcut-icons");
        tauri::async_runtime::spawn_blocking(move || {
            shortcut_icons::sync(root, &data).map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())??;
    }
    Ok(())
}

#[cfg(windows)]
const TASKBAR_WINDOW_ID: windows::core::PCWSTR = windows::core::w!("com.uat.desktop");

#[cfg(windows)]
fn align_taskbar_identity(hwnd: windows::Win32::Foundation::HWND) -> windows::core::Result<()> {
    use windows::Win32::{
        Storage::EnhancedStorage::PKEY_AppUserModel_ID,
        UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow},
    };
    unsafe {
        let store: IPropertyStore = SHGetPropertyStoreForWindow(hwnd)?;
        // Skip the write when already set, so logo changes do not make
        // Explorer regroup the taskbar button.
        if store.GetValue(&PKEY_AppUserModel_ID)?.to_string() == TASKBAR_WINDOW_ID.to_string()? {
            return Ok(());
        }
        write_identity(&store, TASKBAR_WINDOW_ID)?;
        store.Commit()
    }
}

#[cfg(windows)]
fn write_identity(
    store: &windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore,
    id: windows::core::PCWSTR,
) -> windows::core::Result<()> {
    use std::mem::ManuallyDrop;
    use windows::Win32::{
        Storage::EnhancedStorage::PKEY_AppUserModel_ID,
        System::{
            Com::StructuredStorage::{
                PROPVARIANT, PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0,
            },
            Variant::VT_LPWSTR,
        },
        UI::Shell::SHStrDupW,
    };
    unsafe {
        // PROPVARIANT's Drop releases the duplicated string.
        let value = PROPVARIANT {
            Anonymous: PROPVARIANT_0 {
                Anonymous: ManuallyDrop::new(PROPVARIANT_0_0 {
                    vt: VT_LPWSTR,
                    Anonymous: PROPVARIANT_0_0_0 {
                        pwszVal: SHStrDupW(id)?,
                    },
                    ..Default::default()
                }),
            },
        };
        store.SetValue(&PKEY_AppUserModel_ID, &value)
    }
}

#[cfg(windows)]
fn sync_taskbar_icon(hwnd: windows_sys::Win32::Foundation::HWND) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SendMessageW, ICON_BIG, ICON_SMALL, WM_GETICON, WM_SETICON,
    };
    // Both calls run on the owner thread. Tao retains the icon until
    // replacement or destruction, so never destroy the borrowed handle.
    unsafe {
        let icon = SendMessageW(hwnd, WM_GETICON, ICON_SMALL as usize, 0);
        if icon != 0 {
            SendMessageW(hwnd, WM_SETICON, ICON_BIG as usize, icon);
        }
    }
}

#[tauri::command]
pub fn set_visual_brand(
    window: tauri::WebviewWindow,
    classic: bool,
    pixels: Option<Vec<u8>>,
) -> Result<(), String> {
    let app = window.app_handle();
    let icon = if let Some(data) = pixels {
        if data.len() != 32 * 32 * 4 {
            return Err("Tamanho de ícone inválido".into());
        }
        tauri::image::Image::new_owned(data, 32, 32)
    } else if classic {
        tauri::image::Image::new_owned(include_bytes!("../icons/classic98.rgba").to_vec(), 32, 32)
    } else {
        app.default_window_icon()
            .cloned()
            .ok_or("Ícone indisponível")?
    };
    window.set_icon(icon.clone()).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    if window.label() == "main" {
        let target = window.clone();
        window
            .run_on_main_thread(move || {
                if let Ok(hwnd) = target.hwnd() {
                    if let Err(error) =
                        align_taskbar_identity(windows::Win32::Foundation::HWND(hwnd.0))
                    {
                        eprintln!(
                            "Falha ao definir a identidade da janela na barra de tarefas: {error}"
                        );
                    }
                    sync_taskbar_icon(hwnd.0);
                }
            })
            .map_err(|error| error.to_string())?;
    }
    if window.label() == "main" {
        if let Some(tray) = app.tray_by_id("sftranslator-tray") {
            tray.set_icon(Some(icon)).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_bad_visual_settings() {
        assert!(validate(&serde_json::json!({"scale":1.1,"layout":"top"})).is_ok());
        assert!(validate(&serde_json::json!({"scale":8})).is_err());
        assert!(validate(&serde_json::json!({"layout":"bad"})).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn taskbar_tracks_repeated_window_icon_changes() {
        use std::ptr::{null, null_mut};
        use windows_sys::Win32::UI::WindowsAndMessaging::*;
        // Use an invisible native window and shared system icons.
        unsafe {
            let hwnd = CreateWindowExW(
                0,
                windows_sys::core::w!("STATIC"),
                null(),
                WS_POPUP,
                0,
                0,
                1,
                1,
                null_mut(),
                null_mut(),
                null_mut(),
                null(),
            );
            assert!(!hwnd.is_null());
            let native = windows::Win32::Foundation::HWND(hwnd);
            for _ in 0..2 {
                super::align_taskbar_identity(native).unwrap();
            }
            {
                use windows::Win32::{
                    Storage::EnhancedStorage::PKEY_AppUserModel_ID,
                    UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow},
                };
                let store: IPropertyStore = SHGetPropertyStoreForWindow(native).unwrap();
                let id = store.GetValue(&PKEY_AppUserModel_ID).unwrap().to_string();
                assert_eq!(id, "com.uat.desktop");
                // Use the installer's identity for the window and shortcuts.
                let config: serde_json::Value =
                    serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
                assert_eq!(config["identifier"], id);
            }
            for resource in [IDI_INFORMATION, IDI_WARNING] {
                let icon = LoadIconW(null_mut(), resource);
                assert!(!icon.is_null());
                SendMessageW(hwnd, WM_SETICON, ICON_SMALL as usize, icon as isize);
                super::sync_taskbar_icon(hwnd);
                assert_eq!(
                    SendMessageW(hwnd, WM_GETICON, ICON_BIG as usize, 0),
                    icon as isize
                );
            }
            DestroyWindow(hwnd);
        }
    }
}
