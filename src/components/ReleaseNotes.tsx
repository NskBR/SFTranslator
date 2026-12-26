import { useEffect, useState, type ReactNode } from "react";
import { FileText, ChevronDown } from "lucide-react";
import { X } from "./icons";
const files = import.meta.glob("../../docs/release-notes/*.txt", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
export const releaseHistory = Object.entries(files)
  .map(([path, text]) => ({
    version: path.split("/").pop()!.replace(".txt", ""),
    text,
  }))
  .sort((a, b) => {
    const x = a.version.split(".").map(Number),
      y = b.version.split(".").map(Number);
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  });
const preference = "sftranslator-show-release-notes";
function enabled() {
  try {
    return localStorage.getItem(preference) !== "false";
  } catch {
    return true;
  }
}
function sections(text: string) {
  const groups: { title: string; items: string[] }[] = [];
  let current: (typeof groups)[number] | undefined;
  for (const line of text.split(/\r?\n/).map((x) => x.trim())) {
    if (!line || /^(?:##\s*)?SFTranslator\s+\d/i.test(line)) continue;
    if (
      /^##\s+/.test(line) ||
      (!line.startsWith("- ") && line.length < 48 && !/[.!?]$/.test(line))
    ) {
      current = { title: line.replace(/^##\s+|:$/g, ""), items: [] };
      groups.push(current);
      continue;
    }
    if (!current) {
      current = { title: "Novidades", items: [] };
      groups.push(current);
    }
    current.items.push(line.replace(/^[-*]\s+/, ""));
  }
  return groups.filter((g) => g.items.length);
}
function NoteGroups({ version }: { version: string }) {
  const note = releaseHistory.find((item) => item.version === version);
  if (!note) return <p>Notas desta versão ainda não disponíveis.</p>;
  return (
    <div className="patch-groups">
      {sections(note.text).map(({ title, items }, index) => (
        <details key={index} open>
          <summary>
            {title}
            <span>{items.length}</span>
            <ChevronDown size={16} />
          </summary>
          <ul>
            {items.map((item, i) => (
              <li key={i}>
                {item
                  .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
                  .map((part, j) =>
                    part.startsWith("**") ? (
                      <strong key={j}>{part.slice(2, -2)}</strong>
                    ) : part.startsWith("`") ? (
                      <code key={j}>{part.slice(1, -1)}</code>
                    ) : (
                      part
                    ),
                  )}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
function Preference() {
  const [checked, setChecked] = useState(enabled);
  return (
    <label className="patch-pref">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          setChecked(e.target.checked);
          try {
            localStorage.setItem(preference, String(e.target.checked));
          } catch {}
        }}
      />
      Mostrar notas após atualizar
    </label>
  );
}
export function ReleaseNotesSettings({
  version,
  action,
  status,
}: {
  version: string;
  action?: ReactNode;
  status?: string;
}) {
  const [choice, choose] = useState<string>();
  const selected = choice ?? version;
  const versions = releaseHistory.map((item) => item.version);
  if (!versions.includes(version)) versions.unshift(version);
  return (
    <div className="patch-layout">
      <div className="patch-rail">
        <nav aria-label="Histórico de versões">
          {versions.map((v) => (
            <button
              key={v}
              aria-label={"Versão " + v}
              aria-pressed={selected === v}
              onClick={() => choose(v)}
            >
              v{v}
              {version === v && <small>Atual</small>}
            </button>
          ))}
        </nav>
        <div className="patch-actions">
          <Preference />
          {status && <small role="status">{status}</small>}
          {action}
        </div>
      </div>
      <section
        key={selected}
        className="patch-reader"
        aria-label={"Notas da versão " + selected}
        tabIndex={0}
      >
        <NoteGroups version={selected} />
      </section>
    </div>
  );
}
export function ReleaseNotes({ version }: { version: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    try {
      if (
        enabled() &&
        localStorage.getItem("sftranslator-release-seen") !== version &&
        releaseHistory.some((item) => item.version === version)
      )
        setSelected(version);
    } catch {}
  }, [version]);
  const close = () => {
    setSelected(null);
    try {
      localStorage.setItem("sftranslator-release-seen", version);
    } catch {}
  };
  useEffect(() => {
    if (!selected) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [selected, version]);
  if (!selected) return null;
  return (
    <div
      className="modal-backdrop release-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className="release-notes-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-title"
      >
        <header>
          <span className="editor-heading-icon">
            <FileText size={22} />
          </span>
          <div>
            <h2 id="release-title">Notas da atualização</h2>
            <p>Versão {selected}</p>
          </div>
          <button
            aria-label="Fechar notas da atualização"
            onClick={close}
            autoFocus
          >
            <X size={19} />
          </button>
        </header>
        <div className="release-notes-body">
          <NoteGroups version={selected} />
        </div>
        <footer>
          <Preference />
          <button className="primary" onClick={close}>
            Entendi
          </button>
        </footer>
      </section>
    </div>
  );
}
