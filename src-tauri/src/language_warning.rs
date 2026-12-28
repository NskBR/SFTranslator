use std::collections::VecDeque;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

pub const MESSAGE: &str = "O idioma selecionado no fluxo de tradução parece diferente do idioma do jogo. Altere o fluxo de tradução ou o idioma do jogo.";

pub fn original(text: &str) -> Option<&str> {
    if let Some(log) = text.strip_prefix("[TRAD] ") {
        return Some(log.split_once(" | ")?.1.split_once(" => ")?.0);
    }
    Some(text.split_once("TRAD: ")?.1.split_once(" -> ")?.0)
}

#[derive(Default)]
pub struct Detector {
    expected: Option<&'static str>,
    recent: VecDeque<String>,
    menu: VecDeque<String>,
    portuguese_menu: Vec<String>,
}

impl Detector {
    pub fn new(source: &str) -> Self {
        let code = match source
            .to_ascii_lowercase()
            .split(['-', '_'])
            .next()
            .unwrap_or("")
        {
            "en" => "eng",
            "pb" | "pt" => "por",
            "zh" | "zt" => "cmn",
            "ja" | "jp" => "jpn",
            "fr" => "fra",
            "es" => "spa",
            "de" => "deu",
            "ru" => "rus",
            "ko" => "kor",
            "it" => "ita",
            "nl" => "nld",
            "ar" => "ara",
            "tr" => "tur",
            "pl" => "pol",
            "uk" => "ukr",
            "hi" => "hin",
            "sv" => "swe",
            "fi" => "fin",
            "vi" => "vie",
            "cs" => "ces",
            "id" => "ind",
            "th" => "tha",
            _ => return Self::default(),
        };
        Self {
            expected: Some(code),
            ..Self::default()
        }
    }

    pub fn for_game(source: &str, engine: &str) -> Self {
        let mut detector = Self::new(source);
        if engine == "Unity" && detector.expected == Some("eng") {
            if let Some(json) = crate::engine_modules::module("unity")
                .and_then(|mut files| files.remove("uat-unity/loaders.json"))
            {
                detector.read_menu(&json);
            }
        }
        detector
    }

    fn read_menu(&mut self, json: &str) {
        if let Ok(data) = serde_json::from_str::<serde_json::Value>(json) {
            if let Some(words) = data["languageHints"]["pt"].as_array() {
                self.portuguese_menu = words
                    .iter()
                    .take(128)
                    .filter_map(|w| w.as_str())
                    .filter(|w| w.len() <= 40)
                    .map(str::to_lowercase)
                    .collect();
            }
        }
    }

    pub fn observe(&mut self, input: &str) -> bool {
        let Some(expected) = self.expected else {
            return false;
        };
        if input.contains("://") {
            return false;
        }
        // Tags, shortcut labels and character names are poor language samples.
        let mut tag = false;
        let plain: String = input
            .chars()
            .take(320)
            .map(|c| {
                if c == '<' {
                    tag = true;
                }
                if c == '>' {
                    tag = false;
                    return ' ';
                }
                if !tag && c.is_alphabetic() {
                    c
                } else {
                    ' '
                }
            })
            .collect();
        let line = plain
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase();
        let letters = line.chars().filter(|c| c.is_alphabetic()).count();
        if letters < 3 {
            return false;
        }
        // Short menu entries count only as exact matches from the signed catalog.
        if !self.portuguese_menu.is_empty() && !self.menu.contains(&line) {
            if self.menu.len() == 6 {
                self.menu.pop_front();
            }
            self.menu.push_back(line.clone());
            if self
                .menu
                .iter()
                .filter(|s| self.portuguese_menu.contains(s))
                .count()
                >= 3
            {
                self.expected = None;
                return true;
            }
        }
        let unspaced=line.chars().filter(|c|matches!(*c,
            '\u{3040}'..='\u{30ff}'|'\u{3400}'..='\u{9fff}'|'\u{ac00}'..='\u{d7af}'|'\u{0e00}'..='\u{0e7f}')).count();
        if (unspaced < 7 && (letters < 14 || line.split_whitespace().count() < 3))
            || self.recent.contains(&line)
        {
            return false;
        }
        if self.recent.len() == 6 {
            self.recent.pop_front();
        }
        self.recent.push_back(line);
        if self.recent.len() < 3 {
            return false;
        }
        let sample = self.recent.iter().cloned().collect::<Vec<_>>().join(" ");
        if sample.chars().filter(|c| c.is_alphabetic()).count()
            < if unspaced >= 7 { 24 } else { 90 }
        {
            return false;
        }
        let Some(info) = whatlang::detect(&sample) else {
            return false;
        };
        if info.lang().code() == expected || !info.is_reliable() || info.confidence() < 0.9 {
            return false;
        }
        let matches = self
            .recent
            .iter()
            .filter(|s| whatlang::detect_lang(s) == Some(info.lang()))
            .count();
        if matches < 3
            || matches * 2 < self.recent.len()
            || self
                .recent
                .iter()
                .filter(|s| whatlang::detect_lang(s).is_some_and(|l| l.code() == expected))
                .count()
                >= matches
        {
            return false;
        }
        self.expected = None;
        self.recent.clear();
        true
    }
}

// Client bounds in physical pixels, including negative monitor coordinates.
#[derive(Clone, Copy)]
struct Bounds {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

impl Bounds {
    fn placement(self, scale: f64) -> (i32, i32, u32, u32) {
        let px = |n: f64| (n * scale).round() as i32;
        let margin = px(14.);
        let width = px(362.).min((self.right - self.left - 2 * margin).max(1));
        let height = px(116.).min((self.bottom - self.top - 2 * margin).max(1));
        (
            self.right - margin - width,
            self.top + margin,
            width as u32,
            height as u32,
        )
    }
}

#[cfg(windows)]
fn game_bounds(pid: Option<u32>) -> Option<Bounds> {
    use windows_sys::Win32::{
        Foundation::{POINT, RECT},
        Graphics::Gdi::ClientToScreen,
        UI::WindowsAndMessaging::{GetClientRect, GetForegroundWindow, GetWindowThreadProcessId},
    };
    let mut owner = 0;
    let mut rect = RECT::default();
    let mut origin = POINT::default();
    unsafe {
        let hwnd = GetForegroundWindow();
        GetWindowThreadProcessId(hwnd, &mut owner);
        if owner != pid?
            || GetClientRect(hwnd, &mut rect) == 0
            || ClientToScreen(hwnd, &mut origin) == 0
        {
            return None;
        }
    }
    Some(Bounds {
        left: origin.x,
        top: origin.y,
        right: origin.x + rect.right,
        bottom: origin.y + rect.bottom,
    })
}

#[cfg(not(windows))]
fn game_bounds(_: Option<u32>) -> Option<Bounds> {
    None
}

pub fn show(app: &AppHandle, pid: Option<u32>) {
    let game = game_bounds(pid);
    let monitor = game
        .and_then(|g| {
            app.monitor_from_point(
                (g.left + g.right) as f64 / 2.,
                (g.top + g.bottom) as f64 / 2.,
            )
            .ok()
            .flatten()
        })
        .or_else(|| app.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return };
    let area = monitor.work_area();
    let screen = Bounds {
        left: area.position.x,
        top: area.position.y,
        right: area.position.x + area.size.width as i32,
        bottom: area.position.y + area.size.height as i32,
    };
    let scale = monitor.scale_factor();
    let bounds = game
        .map(|g| Bounds {
            left: g.left.max(screen.left),
            top: g.top.max(screen.top),
            right: g.right.min(screen.right),
            bottom: g.bottom.min(screen.bottom),
        })
        .filter(|g| {
            (g.right - g.left) as f64 >= 320. * scale && (g.bottom - g.top) as f64 >= 144. * scale
        })
        .unwrap_or(screen);
    let (x, y, width, height) = bounds.placement(scale);
    let window = WebviewWindowBuilder::new(
        app,
        format!("language-{}", uuid::Uuid::new_v4()),
        WebviewUrl::App("language-warning.html".into()),
    )
    .title("SFTranslator · Idioma do jogo")
    .visible(false)
    .inner_size(362., 116.)
    .decorations(false)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .focusable(false);
    match window.build() {
        Ok(w) => {
            let display = w
                .set_ignore_cursor_events(true)
                .and_then(|_| w.set_position(tauri::PhysicalPosition::new(x, y)))
                .and_then(|_| w.set_size(tauri::PhysicalSize::new(width, height)))
                .and_then(|_| w.show());
            if let Err(e) = display {
                eprintln!("Falha ao posicionar o aviso: {e}");
                let _ = w.destroy();
                return;
            }
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(12));
                let _ = w.destroy();
            });
        }
        Err(e) => eprintln!("Falha ao mostrar aviso de idioma: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn warning_uses_game_corner_on_scaled_secondary_display() {
        let game = Bounds {
            left: -1800,
            top: 100,
            right: -200,
            bottom: 1000,
        };
        assert_eq!(game.placement(1.5), (-764, 121, 543, 174));
        let small = Bounds {
            left: 20,
            top: 30,
            right: 340,
            bottom: 300,
        };
        assert_eq!(small.placement(1.), (34, 44, 292, 116));
    }
    #[test]
    fn short_menu_requires_three_distinct_matches() {
        let mut detector = Detector::new("en");
        detector.read_menu(r#"{"languageHints":{"pt":["jogar","opções","sair"]}}"#);
        assert!(!detector.observe("Jogar"));
        assert!(!detector.observe("Jogar"));
        assert!(!detector.observe("Opções"));
        assert!(detector.observe("Sair"));
        assert!(!detector.observe("Jogar"));
    }
    #[test]
    fn soulscape_short_english_choices_do_not_trigger_warning() {
        let mut detector = Detector::new("en");
        for entry in [
            "<sprite=2>",
            "Shift",
            "Jena Piglet (Neutral, Affection: 35)",
            "7. More...",
            "7. Propose Love",
            "6. Make Love",
            "5. Demonstrate",
            "4. Give Present",
            "3. Make Joke",
            "2. Compliment",
            "1. Small Talk",
            "Bob",
        ] {
            assert!(!detector.observe(entry), "{entry}");
        }
        assert!(!detector.observe("Você precisa comprar uma licença para continuar."));
    }
    #[test]
    fn mismatch_once() {
        let mut detector = Detector::new("en");
        let mut portuguese = Detector::new("pb");
        let lines=["Segure: Embalar prateleira","Segure: Embalar o caixa","Sem ofertas hoje","Ofertas de hoje","Abasteça antes da correria","Desbloqueie esta categoria com uma licença para fazer pedidos e montar o setup ideal para seus clientes.","Você ainda não tem licença para estocar estes."];
        assert_eq!(
            lines
                .iter()
                .cycle()
                .take(14)
                .filter(|s| detector.observe(s))
                .count(),
            1
        );
        assert!(!lines.iter().any(|s| portuguese.observe(s)));
    }
    #[test]
    fn ignores_target_and_repeated_names() {
        let mut detector = Detector::new("en");
        assert_eq!(original("OK TRAD: 'Hi' -> 'Oi'"), Some("'Hi'"));
        for line in [
            "Alex Jones",
            "Alex Jones",
            "Hold: Pack shelf",
            "No offers today",
            "Today's offers",
            "Stock up before the rush",
            "Unlock this category with a license to place orders.",
        ] {
            let log = format!("[TRAD] en -> zh | {line} => 中文");
            assert_eq!(original(&log), Some(line));
            assert!(!detector.observe(original(&log).unwrap()));
        }
    }
}
