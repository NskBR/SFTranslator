use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
};

pub type Bindings = HashMap<String, String>;

fn shortcut(map: &Bindings) -> Result<u16, String> {
    // Older versions stored one letter per XUnity action. Those entries are inert.
    match map.get("menu").map(String::as_str).unwrap_or("F8") {
        "F6" => Ok(0x75),
        "F7" => Ok(0x76),
        "F8" => Ok(0x77),
        "F9" => Ok(0x78),
        "F10" => Ok(0x79),
        "F11" => Ok(0x7a),
        _ => Err("Escolha uma tecla entre F6 e F11.".into()),
    }
}
pub fn validate(map: &Bindings) -> Result<(), String> {
    shortcut(map).map(|_| ())
}

#[derive(Serialize, Deserialize, Clone, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Pins {
    metrics: bool,
    text: bool,
    large: bool,
}
#[derive(Serialize, Default)]
pub struct Panel {
    #[serde(skip)]
    pub label: String,
    #[serde(skip)]
    ready: bool,
    name: String,
    engine: String,
    flow: String,
    key: String,
    pub open: bool,
    #[serde(skip)]
    toggle_original: bool,
    alert: Option<String>,
    #[serde(skip)]
    started: Option<std::time::Instant>,
    pub words: u64,
    pub failed: u64,
    pub latency: Option<u64>,
    pub warning: bool,
    pins: Pins,
    history: VecDeque<(String, String)>,
}
impl Panel {
    pub fn new(game: &crate::Game) -> Self {
        let mid = if game.flow_mode == "chain" {
            " → EN"
        } else {
            ""
        };
        Self {
            label: format!("overlay-{}", uuid::Uuid::new_v4()),
            name: game.name.clone(),
            started: Some(std::time::Instant::now()),
            engine: game.engine.clone(),
            flow: format!(
                "{}{mid} → {}",
                game.source_language.to_uppercase(),
                game.target_language.to_uppercase()
            ),
            ..Self::default()
        }
    }
    pub fn record(&mut self, original: &str, line: &str) {
        let split = if line.starts_with("[TRAD] ") {
            " => "
        } else {
            " -> "
        };
        if let Some((_, target)) = line.split_once(split) {
            if target.trim().is_empty() {
                return;
            }
            let pair = (
                original.chars().take(600).collect(),
                target.chars().take(600).collect(),
            );
            if self.history.front() != Some(&pair) {
                self.history.push_front(pair);
                self.history.truncate(30);
            }
        }
    }
}

#[tauri::command]
pub(crate) fn overlay_data(
    window: tauri::WebviewWindow,
    pins: Option<Pins>,
    close: Option<bool>,
    original: Option<bool>,
) -> Result<serde_json::Value, String> {
    let state = crate::session::panel(window.label()).ok_or("Sessão encerrada.")?;
    let mut p = state.lock().unwrap();
    if let Some(next) = pins {
        p.pins = next;
    }
    if original == Some(true) {
        if p.engine != "Unity" || !p.open {
            return Err("Ação disponível no menu Unity.".into());
        }
        p.toggle_original = true;
        p.alert = None;
        p.open = false;
    }
    if close == Some(true) {
        p.open = false;
    }
    p.ready = true;
    let mut data = serde_json::to_value(&*p).map_err(|e| e.to_string())?;
    data["seconds"] =
        serde_json::json!(p.started.map(|t| t.elapsed().as_secs()).unwrap_or_default());
    if !p.open {
        if let Some(lines) = data["history"].as_array_mut() {
            lines.truncate(8);
        }
    }
    Ok(data)
}

#[cfg(windows)]
pub use win::listen;
#[cfg(windows)]
mod win {
    use super::*;
    use std::{thread, time::Duration};
    use tauri::{PhysicalPosition, WebviewUrl, WebviewWindowBuilder};
    use windows_sys::Win32::{
        Foundation::RECT,
        UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
    };

    pub struct Listener(std::sync::mpsc::Sender<()>);
    impl Drop for Listener {
        fn drop(&mut self) {
            let _ = self.0.send(());
        }
    }
    fn held(key: u16) -> bool {
        unsafe { GetAsyncKeyState(key as i32) < 0 }
    }

    // XUnity exposes the original/translated view through its Alt+T command.
    // Only dispatch after the user clicked the menu and the game regained focus.
    fn toggle_text(hwnd: windows_sys::Win32::Foundation::HWND, pid: u32) -> bool {
        let mut owner = 0;
        for _ in 0..12 {
            if unsafe { GetForegroundWindow() } == hwnd {
                break;
            }
            thread::sleep(Duration::from_millis(15));
        }
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut owner);
        }
        if owner != pid
            || unsafe { GetForegroundWindow() } != hwnd
            || [VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN, b'T' as u16]
                .into_iter()
                .any(held)
        {
            return false;
        }
        let input = |vk: u16, flags| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16,
                    dwFlags: flags,
                    ..Default::default()
                },
            },
        };
        let keys = [input(VK_LMENU, 0), input(b'T' as u16, 0)];
        let release = [
            input(b'T' as u16, KEYEVENTF_KEYUP),
            input(VK_LMENU, KEYEVENTF_KEYUP),
        ];
        let size = std::mem::size_of::<INPUT>() as i32;
        let sent = unsafe { SendInput(2, keys.as_ptr(), size) };
        if sent == 0 {
            return false;
        }
        if sent == 2 {
            thread::sleep(Duration::from_millis(65));
        }
        let released = unsafe { SendInput(sent, release[(2 - sent) as usize..].as_ptr(), size) };
        sent == 2 && released == 2
    }
    pub fn listen(app: &tauri::AppHandle, pid: u32, state: Arc<Mutex<Panel>>) -> Listener {
        let key = crate::load_settings(app)
            .ok()
            .and_then(|s| shortcut(&s.overlay_keys).ok())
            .unwrap_or(0x77);
        let label = {
            let mut p = state.lock().unwrap();
            p.key = format!("F{}", key - 0x6f);
            p.label.clone()
        };
        let app = app.clone();
        let (tx, rx) = std::sync::mpsc::channel();
        thread::spawn(move || {
            let mut window: Option<tauri::WebviewWindow> = None;
            let mut previous: Option<(bool, i32, i32, i32, i32)> = None;
            let mut game_window = std::ptr::null_mut();
            let mut down = false;
            let mut delay = 40;
            while matches!(
                rx.recv_timeout(Duration::from_millis(delay)),
                Err(std::sync::mpsc::RecvTimeoutError::Timeout)
            ) {
                let fg = unsafe { GetForegroundWindow() };
                let mut owner = 0;
                unsafe {
                    GetWindowThreadProcessId(fg, &mut owner);
                }
                let game = owner == pid;
                if game {
                    game_window = fg;
                }
                let menu = !game
                    && owner == std::process::id()
                    && window
                        .as_ref()
                        .is_some_and(|w| w.hwnd().is_ok_and(|h| h.0 == fg));
                delay = if game || menu { 25 } else { 120 };
                let pressed = held(key);
                let toggle = pressed
                    && !down
                    && ![VK_MENU, VK_CONTROL, VK_SHIFT, VK_LWIN, VK_RWIN]
                        .into_iter()
                        .any(held);
                down = pressed;
                if !game && !menu {
                    if previous.take().is_some() {
                        {
                            let mut p = state.lock().unwrap();
                            p.open = false;
                            p.toggle_original = false;
                        }
                        if let Some(w) = &window {
                            let _ = w.hide();
                        }
                    }
                    continue;
                }
                let (open, pins, ready, original) = {
                    let mut p = state.lock().unwrap();
                    if toggle {
                        p.open = !p.open;
                    }
                    (
                        p.open,
                        p.pins.clone(),
                        p.ready,
                        std::mem::take(&mut p.toggle_original),
                    )
                };
                if original {
                    if let Some(w) = &window {
                        let _ = w.hide();
                    }
                    previous = None;
                    if menu {
                        unsafe {
                            SetForegroundWindow(game_window);
                        }
                    }
                    if !toggle_text(game_window, pid) {
                        let mut p = state.lock().unwrap();
                        p.alert = Some(
                            "Não foi possível alternar o texto. Volte ao jogo e tente novamente."
                                .into(),
                        );
                        p.open = true;
                    }
                    continue;
                }
                if !open && !(pins.metrics || pins.text) {
                    if let Some(w) = window.take() {
                        let _ = w.destroy();
                        state.lock().unwrap().ready = false;
                        previous = None;
                        if menu {
                            unsafe {
                                SetForegroundWindow(game_window);
                            }
                        }
                    }
                    continue;
                }
                if window.is_none() {
                    match WebviewWindowBuilder::new(
                        &app,
                        &label,
                        WebviewUrl::App("index.html".into()),
                    )
                    .title("SFTranslator · Sobreposição")
                    .visible(false)
                    .focused(false)
                    .decorations(false)
                    .always_on_top(true)
                    .skip_taskbar(true)
                    .transparent(true)
                    .shadow(false)
                    .resizable(false)
                    .inner_size(462., 402.)
                    .build()
                    {
                        Ok(w) => window = Some(w),
                        Err(e) => {
                            state.lock().unwrap().open = false;
                            eprintln!("Falha no overlay: {e}");
                            break;
                        }
                    }
                    continue;
                }
                if !ready {
                    continue;
                }
                let w = window.as_ref().unwrap();
                let mut rect = RECT::default();
                let mut origin = windows_sys::Win32::Foundation::POINT::default();
                if unsafe { GetClientRect(game_window, &mut rect) } == 0
                    || unsafe {
                        windows_sys::Win32::Graphics::Gdi::ClientToScreen(game_window, &mut origin)
                    } == 0
                    || rect.right <= 0
                    || rect.bottom <= 0
                {
                    continue;
                }
                let layout = (open, origin.x, origin.y, rect.right, rect.bottom);
                if previous.as_ref() == Some(&layout) {
                    continue;
                }
                if previous.as_ref().is_none_or(|old| old.0 != open) {
                    let _ = w.eval("window.dispatchEvent(new Event('sf-overlay-mode'))");
                }
                previous = Some(layout);
                let _ = w.set_ignore_cursor_events(!open);
                let _ = w.set_focusable(open);
                let _ = w.set_position(PhysicalPosition::new(origin.x, origin.y));
                let _ = w.set_size(tauri::PhysicalSize::new(
                    rect.right as u32,
                    rect.bottom as u32,
                ));
                let _ = w.show();
                if open {
                    let _ = w.set_focus();
                } else if menu {
                    unsafe {
                        SetForegroundWindow(game_window);
                    }
                }
            }
            if let Some(w) = window {
                let _ = w.destroy();
            }
        });
        Listener(tx)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn single_key_and_legacy_settings() {
        let mut keys = Bindings::from([("R".into(), "G".into())]);
        assert_eq!(shortcut(&keys), Ok(0x77));
        keys.insert("menu".into(), "F4".into());
        assert!(validate(&keys).is_err());
    }
    #[test]
    fn bounded_history() {
        let mut p = Panel::default();
        for n in 0..50 {
            p.record("hello", &format!("[TRAD] en -> pb | hello => olá {n}"));
        }
        assert_eq!(p.history.len(), 30);
        assert_eq!(p.history[0].1, "olá 49");
    }
}
