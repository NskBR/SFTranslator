use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    path::Path,
    time::SystemTime,
};

pub fn describe(code: u32) -> &'static str {
    match code {
        0xc0000005 => "Violação de acesso à memória",
        0xc0000409 => "Encerramento de emergência do processo",
        0xc00000fd => "Estouro da pilha de execução",
        0xe0434352 => "Exceção do .NET",
        0xc000001d => "Instrução inválida",
        0xc0000135 => "Biblioteca necessária não encontrada",
        _ => "Saída com código diferente de zero",
    }
}

#[cfg(windows)]
pub fn event(pid: u32, exe: &Path, started: SystemTime) -> Option<String> {
    use std::os::windows::process::CommandExt;
    let since = chrono::DateTime::<chrono::Utc>::from(started)
        .format("%Y-%m-%dT%H:%M:%S%.3fZ")
        .to_string();
    let filter=format!("/q:*[System[Provider[@Name='Application Error'] and EventID=1000 and TimeCreated[@SystemTime >= '{since}']] and EventData[Data[@Name='ProcessId']='0x{pid:x}']]");
    let tool =
        std::path::PathBuf::from(std::env::var_os("SystemRoot")?).join("System32/wevtutil.exe");
    for attempt in 0..3 {
        if attempt > 0 {
            std::thread::sleep(std::time::Duration::from_millis(450));
        }
        let out = std::process::Command::new(&tool)
            .args([
                "qe",
                "Application",
                &filter,
                "/rd:true",
                "/c:1",
                "/f:xml",
                "/uni:true",
            ])
            .creation_flags(0x08000000)
            .output()
            .ok()?;
        if !out.status.success() {
            return None;
        }
        let xml = String::from_utf16_lossy(
            &out.stdout
                .chunks_exact(2)
                .map(|p| u16::from_le_bytes([p[0], p[1]]))
                .collect::<Vec<_>>(),
        );
        if xml.contains("<EventData>") {
            return parse_event(&xml, exe);
        }
    }
    None
}
#[cfg(not(windows))]
pub fn event(_: u32, _: &Path, _: SystemTime) -> Option<String> {
    None
}

fn parse_event(xml: &str, exe: &Path) -> Option<String> {
    let field = |key: &str| {
        xml.split_once(&format!("<Data Name='{key}'>"))
            .and_then(|(_, v)| v.split_once("</Data>"))
            .map(|(v, _)| {
                v.replace("&lt;", "<")
                    .replace("&gt;", ">")
                    .replace("&apos;", "'")
                    .replace("&quot;", "\"")
                    .replace("&amp;", "&")
            })
    };
    if field("AppPath")?.to_lowercase()
        != exe
            .to_string_lossy()
            .trim_start_matches(r"\\?\")
            .to_lowercase()
    {
        return None;
    }
    Some(format!(
        "Windows · evento 1000 · {} ({}) · exceção 0x{} · deslocamento 0x{}",
        field("ModuleName")?,
        field("ModuleVersion")?,
        field("ExceptionCode")?,
        field("FaultingOffset")?
    ))
}

fn excerpt(path: &Path, start: SystemTime, lines: &mut Vec<String>) {
    let Ok(mut file) = fs::File::open(path) else {
        return;
    };
    let Ok(meta) = file.metadata() else { return };
    if !meta.is_file() || !meta.modified().is_ok_and(|t| t >= start) {
        return;
    }
    let mut buf = Vec::new();
    if file
        .seek(SeekFrom::Start(meta.len().saturating_sub(131072)))
        .is_err()
        || file.take(131072).read_to_end(&mut buf).is_err()
    {
        return;
    }
    let text = String::from_utf8_lossy(&buf);
    lines.push(format!(
        "{} · contexto da sessão, sem causa confirmada",
        path.file_name().unwrap_or_default().to_string_lossy()
    ));
    let all: Vec<_> = text.lines().filter(|s| !s.trim().is_empty()).collect();
    let tail = all.len().saturating_sub(5);
    let mut errors: Vec<_> = all[..tail]
        .iter()
        .rev()
        .filter(|s| {
            let s = s.to_ascii_lowercase();
            s.starts_with("[error")
                || s.contains("fatal")
                || s.contains("exception:")
                || s.contains("crash!!!")
        })
        .take(6)
        .collect();
    errors.reverse();
    for line in errors.into_iter().chain(all[tail..].iter()) {
        lines.push(line.chars().take(350).collect());
    }
}

pub fn unreal(bin: &Path, start: SystemTime, lines: &mut Vec<String>) {
    excerpt(&bin.join("ue4ss/UE4SS.log"), start, lines);
    if let Some(project) = bin.parent().and_then(Path::parent) {
        if let Some(name) = project.file_name() {
            excerpt(&project.join("Saved/Logs").join(name).with_extension("log"), start, lines);
        }
    }
}

pub fn unity(exe: &Path, start: SystemTime, lines: &mut Vec<String>) {
    let Some(root) = exe.parent() else { return };
    excerpt(&root.join("BepInEx/LogOutput.log"), start, lines);
    excerpt(&root.join("BepInEx/ErrorLog.log"), start, lines);
    let Some(local) = std::env::var_os("USERPROFILE") else {
        return;
    };
    let mut data = exe.file_stem().unwrap_or_default().to_owned();
    data.push("_Data");
    let Ok(info) = fs::read_to_string(root.join(data).join("app.info")) else {
        return;
    };
    let mut path = std::path::PathBuf::from(local).join("AppData/LocalLow");
    let mut parts = info.trim_start_matches('\u{feff}').lines();
    for _ in 0..2 {
        let Some(part) = parts.next() else { return };
        if part.is_empty() || part.contains(['/', '\\', ':']) || matches!(part, "." | "..") {
            return;
        }
        path.push(part);
    }
    excerpt(&path.join("Player.log"), start, lines);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn event_matches_only_game() {
        let xml = r"<Data Name='AppPath'>D:\A&amp;B.exe</Data><Data Name='ModuleName'>coreclr.dll</Data><Data Name='ModuleVersion'>6</Data><Data Name='ExceptionCode'>c0000005</Data><Data Name='FaultingOffset'>123</Data>";
        assert!(parse_event(xml, Path::new(r"D:\A&B.exe"))
            .unwrap()
            .contains("coreclr.dll"));
        assert!(parse_event(xml, Path::new("other.exe")).is_none());
    }
    #[test]
    fn stale_logs_ignored() {
        let mut lines = vec![];
        excerpt(Path::new("Cargo.toml"), SystemTime::now(), &mut lines);
        assert!(lines.is_empty());
    }
}
