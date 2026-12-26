import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { showNotice } from "./ui/AppNotice";
import { ImagePlus, Send, X, Download, Trash2 } from "lucide-react";

type Report = {
  id: string;
  version: string;
  created: string;
  category: string;
  description: string;
  console: string;
  images: number;
};
const categories = [
  "Interface",
  "Tradução",
  "Instalação",
  "Desempenho",
  "Atualizações",
  "Outro",
];
export function Feedback({
  close,
  notify,
}: {
  close: () => void;
  notify: (s: string) => void;
}) {
  const [category, choose] = useState(categories[0]),
    [description, describe] = useState(""),
    [console, log] = useState("");
  const [images, set] = useState<string[]>([]),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  async function add(files: File[]) {
    if (!files.length || busy) return;
    if (
      files.length + images.length > 3 ||
      files.some(
        (f) =>
          !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
          f.size > 6 * 1024 * 1024,
      )
    )
      return fail("Use até três imagens PNG, JPEG ou WebP de até 6 MB cada.");
    lock(true);
    fail("");
    try {
      const data = await Promise.all(
        files.map(
          (f) =>
            new Promise<string>((ok, no) => {
              const r = new FileReader();
              r.onload = () => ok(String(r.result));
              r.onerror = no;
              r.readAsDataURL(f);
            }),
        ),
      );
      set((prev) => prev.concat(data));
    } catch {
      fail("Não foi possível ler a captura.");
    } finally {
      lock(false);
    }
  }
  async function submit() {
    lock(true);
    try {
      await invoke("store_report", {
        category,
        description: description.trim(),
        console,
        images,
      });
      window.dispatchEvent(new Event("reports-changed"));
      notify("Relato salvo em Configurações → Debug.");
      close();
    } catch (e) {
      fail(String(e));
      lock(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="feedback"
      aria-labelledby="bug-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onPaste={(e) => {
        if (e.clipboardData.files.length) {
          e.preventDefault();
          void add(Array.from(e.clipboardData.files));
        }
      }}
    >
      <header>
        <h2 id="bug-title">Relatar problema</h2>
        <button aria-label="Fechar" disabled={busy} onClick={close}>
          <X size={20} />
        </button>
      </header>
      <section>
        <strong>Categoria</strong>
        <div className="bug-grid">
          {categories.map((c) => (
            <button
              key={c}
              aria-pressed={c === category}
              onClick={() => choose(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <label>
          Descrição
          <textarea
            autoFocus
            required
            maxLength={6000}
            placeholder="O que aconteceu? Como podemos reproduzir o problema?"
            value={description}
            onChange={(e) => describe(e.target.value)}
          />
        </label>
        <label>
          Erro do console (opcional)
          <textarea
            maxLength={24000}
            rows={2}
            placeholder="Cole a mensagem de erro aqui."
            value={console}
            onChange={(e) => log(e.target.value)}
          />
        </label>
        <div className="bug-files">
          <ImagePlus size={20} />
          <div>
            <strong>Imagens</strong>
            <small>Cole ou selecione até três capturas.</small>
          </div>
          <input
            hidden
            ref={input}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              void add(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
          <button
            disabled={busy || images.length === 3}
            onClick={() => input.current?.click()}
          >
            Anexar imagens
          </button>
        </div>
        {!!images.length && (
          <div className="bug-grid">
            {images.map((src, i) => (
              <button
                key={i}
                disabled={busy}
                aria-label={"Remover captura " + (i + 1)}
                onClick={() => set(images.filter((_, n) => n !== i))}
              >
                <img src={src} alt="" />
                <X size={14} />
              </button>
            ))}
          </div>
        )}
        <small>
          Salvo apenas neste computador. Revise os dados antes de compartilhar o
          ZIP.
        </small>
        {error && <p role="alert">{error}</p>}
      </section>
      <footer>
        <button onClick={close} disabled={busy}>
          Cancelar
        </button>
        <button
          className="primary"
          onClick={submit}
          disabled={busy || !description.trim()}
        >
          <Send size={15} />
          Salvar relato
        </button>
      </footer>
    </dialog>
  );
}
export function Debug() {
  const [reports, set] = useState<Report[]>([]),
    [status, msg] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const load = () => {
      invoke<Report[]>("reports")
        .then((items) =>
          set(items.sort((a, b) => b.created.localeCompare(a.created))),
        )
        .catch((e) => msg(String(e)));
    };
    load();
    window.addEventListener("reports-changed", load);
    return () => window.removeEventListener("reports-changed", load);
  }, []);
  async function action(remove: boolean) {
    lock(true);
    try {
      if (remove) {
        if (
          !(await showNotice({
            kind: "delete",
            title: "Excluir todos os relatos?",
            message: "Os relatos e as capturas locais serão removidos. Os arquivos ZIP exportados serão preservados.",
            action: "Excluir relatos",
          }))
        )
          return;
        await invoke("clear_reports");
        set([]);
        msg("Relatos excluídos.");
      } else
        msg("Arquivo salvo em " + (await invoke<string>("export_reports")));
    } catch (e) {
      msg(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="debug-list">
      <header>
        <div>
          <h2>Relatos locais ({reports.length})</h2>
          <small>Cada pasta do ZIP reúne um relato e suas capturas.</small>
        </div>
        <button
          className="secondary"
          disabled={busy || !reports.length}
          onClick={() => action(true)}
        >
          <Trash2 size={15} />
          Limpar relatos
        </button>
        <button
          className="primary"
          disabled={busy || !reports.length}
          onClick={() => action(false)}
        >
          <Download size={15} />
          Baixar ZIP
        </button>
      </header>
      {status && <p role="status">{status}</p>}
      {!reports.length && (
        <p>
          Use o ícone de inseto na barra de título para registrar um problema.
        </p>
      )}
      {reports.map((r) => (
        <details key={r.id}>
          <summary>
            {r.category} · {new Date(r.created).toLocaleString()} · v{r.version}{" "}
            · {r.images} captura(s)
          </summary>
          <p>{r.description}</p>
          {r.console && <pre>{r.console}</pre>}
        </details>
      ))}
    </section>
  );
}
