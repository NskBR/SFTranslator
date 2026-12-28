import type { SessionLine } from "../types";

const errorPrefix = /^\s*(?:(?:\[[\d:., -]+\]|\d\d:\d\d:\d\d)\s*)?(?:\[?(?:error|erro|fatal|exception|panic|falha)\b|traceback \(most recent call last\)|(?:\w+\.)*\w+Exception:)/i;

const infoPrefix = /^\s*(?:(?:\[[\d:., -]+\]|\d\d:\d\d:\d\d)\s*)?(?:\[info\b|info\s*[:|])/i;
const neutralPrefix = /^\s*\[?(?:message|debug|warning|warn|aviso|notice)\b/i;

export function ConsoleLine({ line }: { line: SessionLine }) {
  const { kind, text } = line;
  const standard = text.startsWith("[TRAD] ");
  const marker = standard ? " | " : "TRAD: ";
  const start = standard || kind === "translation" ? text.indexOf(marker) : -1;
  const delimiter = standard ? " => " : " -> ";
  const index = start < 0 ? -1 : text.indexOf(delimiter, start + marker.length);
  const isTranslation = index >= 0;
  const info = kind === "info" || infoPrefix.test(text);
  const error = !isTranslation && (kind === "diagnosis" || errorPrefix.test(text)
    || (kind === "error" && !info && !neutralPrefix.test(text)));
  const end = isTranslation ? index + delimiter.length : text.length;
  const source = text.slice(start + marker.length, index);
  const result = text.slice(end);
  return <p className={error ? "error" : isTranslation ? "translation" : info ? "info" : "neutral"}>
    <time>{line.time}</time><i>{error ? "!" : kind === "system" ? "›" : "·"}</i>
    <span>{text.slice(0, end)}{result && result !== source ? <span className="translated-value">{result}</span> : result}</span>
  </p>;
}
