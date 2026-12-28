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
        let line: String = input
            .chars()
            .take(240)
            .map(|c| if c.is_alphabetic() { c } else { ' ' })
            .collect();
        let line = line.trim().to_lowercase();
        if line.chars().count() < 4 || self.recent.contains(&line) {
            return false;
        }
        if self.recent.len() == 6 {
            self.recent.pop_front();
        }
        self.recent.push_back(line);
        if self.recent.len() < 3 {
            return false;
        }
        if !self.portuguese_menu.is_empty()
            && self
                .recent
                .iter()
                .filter(|s| self.portuguese_menu.contains(s))
                .count()
                >= 3
        {
            self.expected = None;
            return true;
        }
        let sample = self.recent.iter().cloned().collect::<Vec<_>>().join(" ");
        if sample.chars().filter(|c| c.is_alphabetic()).count() < 44 {
            return false;
        }
        let Some(info) = whatlang::detect(&sample) else {
            return false;
        };
        if info.lang().code() == expected || !info.is_reliable() || info.confidence() < 0.85 {
            return false;
        }
        // Require independent evidence beyond a single long line.
        if self
            .recent
            .iter()
            .filter(|s| whatlang::detect_lang(s) == Some(info.lang()))
            .count()
            < 2
        {
            return false;
        }
        self.expected = None;
        self.recent.clear();
        true
    }
}

pub fn show(app: &AppHandle) {
    let window = WebviewWindowBuilder::new(
        app,
        format!("language-{}", uuid::Uuid::new_v4()),
        WebviewUrl::App("language-warning.html".into()),
    )
    .title("SFTranslator · Idioma do jogo")
    .inner_size(490., 132.)
    .center()
    .decorations(false)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .focusable(false);
    match window.build() {
        Ok(w) => {
            let _ = w.set_ignore_cursor_events(true);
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
