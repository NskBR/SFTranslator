import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Download, Package, ShieldCheck, Trash2, Wrench } from "lucide-react";
import { showNotice } from "./ui/AppNotice";

export interface ComponentEntry {
  id: string;
  name: string;
  version: string;
  installed: boolean;
  broken: boolean;
  users: string[];
  size: number;
  unpacked: number;
  digest: string;
  available?: string;
  bytes?: number;
  notes?: string;
  required?: string;
}
const size = (n: number) =>
  (n / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " MiB";
export function useSharedComponents(
  enabled: boolean,
  modules: unknown,
  health: unknown,
) {
  const [items, setItems] = useState<ComponentEntry[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    invoke<ComponentEntry[]>("native_components", { action: "list" })
      .then((data) => {
        if (live) {
          setItems(data);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [enabled, modules, health]);
  return {
    items,
    setItems,
    error,
    count: items.filter((i) => i.installed && i.available).length,
  };
}
export type SharedState = ReturnType<typeof useSharedComponents>;
type Action = "install" | "repair" | "verify" | "remove" | "update";
const labels = {
  install: "Instalar",
  repair: "Reparar",
  verify: "Verificar integridade",
  remove: "Remover",
  update: "Atualizar",
};
const details: Record<string, string> = {
  argos: "Servidor de tradução e OCR · lt.exe",
  renpy: "Servidor do Ren’Py · lt.exe",
  minisbd: "Separação de frases para os cinco motores",
  ue4ss: "Integração com jogos Unreal Engine",
};
export function SharedComponents({
  state,
  blocked,
  setBusy,
  reportProgress,
  notify,
  fail,
  changed,
}: {
  state: SharedState;
  blocked: boolean;
  setBusy: (v: string) => void;
  reportProgress: (value?: number) => void;
  notify: (s: string) => void;
  fail: (s: string) => void;
  changed?: () => Promise<unknown>;
}) {
  const [job, setJob] = useState<{
    id: string;
    task: string;
    progress: number;
    action: Action;
  }>();
  async function run(c: ComponentEntry, action: Action) {
    if (blocked || job) return;
    const remove = action === "remove",
      verify = action === "verify";
    const latest = action === "update" || action === "install";
    const expected = remove
      ? c.digest
      : latest
        ? c.available || c.version
        : c.version;
    if (
      !verify &&
      !(await showNotice({
        kind: remove ? "delete" : "install",
        title: labels[action] + " " + c.name + "?",
        message: remove
          ? "Nenhum motor instalado depende deste pacote. Espaço estimado a liberar · " +
            size(c.unpacked)
          : "Versão " +
            expected +
            " · " +
            size(latest ? (c.bytes ?? c.size) : c.size),
        detail: remove
          ? "Os jogos, modelos e traduções serão preservados."
          : (latest && c.notes ? c.notes + " " : "") +
            "Os arquivos serão conferidos antes do uso. A mudança vale para todos os motores vinculados.",
        action: labels[action],
      }))
    )
      return;
    const task = crypto.randomUUID();
    setBusy("dependency");
    const verb = {install:"Instalando", repair:"Reparando", update:"Atualizando", verify:"Verificando integridade", remove:"Removendo"}[action];
    notify(verb + " · " + c.name);
    fail("");
    setJob({ id: c.id, task, progress: 0, action });
    let unlisten: (() => void) | undefined;
    try {
      if (!verify && !remove)
        unlisten = await listen<{ taskId: string; progress: number }>(
          "native-progress",
          ({ payload }) => {
            if (payload.taskId === task) {
              reportProgress(payload.progress);
              setJob((old) => old && { ...old, progress: payload.progress });
              notify(payload.progress >= 99 ? "Conferindo arquivos · " + c.name : verb + " · " + c.name + " · " + payload.progress + "%");
            }
          },
        );
      const result = await invoke<ComponentEntry[]>("native_components", {
        id: c.id,
        action,
        taskId: task,
        expected,
      });
      state.setItems(result);
      const item = result.find((i) => i.id === c.id)!;
      if (verify) {
        if (item.broken)
          fail(c.name + " · Arquivos ausentes ou alterados. Use Reparar.");
        else notify(c.name + " · Integridade confirmada.");
      } else {
        notify(
          c.name +
            (remove
              ? " removido."
              : " · v" + item.version + " pronta para uso."),
        );
        await changed?.();
      }
    } catch (e) {
      fail(String(e));
    } finally {
      unlisten?.();
      reportProgress();
      setBusy("");
      setJob(undefined);
    }
  }
  if (state.error) return <p role="alert">{state.error}</p>;
  if (!state.items.length)
    return <p role="status">Consultando dependências…</p>;
  return (
    <section className="dependency-grid" aria-label="Dependências">
      {state.items.map((c) => {
        const own = job?.id === c.id ? job : null;
        const primary: Action =
          !c.installed && !c.broken
            ? "install"
            : c.broken
              ? "repair"
              : c.available
                ? "update"
                : "verify";
        const downloading =
          own && ["install", "repair", "update"].includes(own.action);
        const status = c.broken
          ? "Reparo necessário"
          : !c.installed
            ? "Não instalado"
            : c.available
              ? "Atualização disponível"
              : "Instalado";
        return (
          <article key={c.id}>
            <header>
              <Package size={19} />
              <strong>{c.name}</strong>
              <span className="dependency-status">
                <i
                  className={
                    "dot " +
                    (c.broken
                      ? "missing"
                      : !c.installed
                        ? "warn"
                        : c.available
                          ? "update"
                          : "ok")
                  }
                />
                {status}
              </span>
            </header>
            <p>{details[c.id]}</p>
            <div className="dependency-version">
              {c.installed
                ? "v" + c.version
                : "Disponível · v" + (c.available || c.version)}
              {c.installed && c.available ? " → v" + c.available : ""} ·{" "}
              {size(c.bytes ?? c.size)}
              {c.required && " · Requer app " + c.required}
            </div>
            <p className="dependency-users">
              {c.users.length
                ? "Em uso por " + c.users.join(", ")
                : "Nenhum motor vinculado"}
            </p>
            <footer>
              {c.installed && primary !== "verify" && (
                <button
                  className="secondary"
                  data-tip="Verificar integridade"
                  aria-label={"Verificar " + c.name}
                  disabled={blocked}
                  onClick={() => run(c, "verify")}
                >
                  <ShieldCheck size={15} />
                </button>
              )}
              {c.installed && primary !== "repair" && (
                <button
                  className="secondary"
                  data-tip="Reparar"
                  aria-label={"Reparar " + c.name}
                  disabled={blocked}
                  onClick={() => run(c, "repair")}
                >
                  <Wrench size={15} />
                </button>
              )}
              {c.installed && (
                <button
                  className="secondary"
                  disabled={blocked || !!c.users.length}
                  data-tip={
                    c.users.length
                      ? "Desinstale os motores vinculados para liberar este pacote"
                      : "Remover dependência"
                  }
                  aria-label={"Remover " + c.name}
                  onClick={() => run(c, "remove")}
                >
                  <Trash2 size={15} />
                </button>
              )}
              {downloading ? (
                <button
                  className="secondary dependency-action"
                  disabled={own.progress >= 99}
                  onClick={() =>
                    void invoke("cancel_native", { taskId: own.task }).catch(
                      (e) => fail(String(e)),
                    )
                  }
                >
                  {own.progress >= 99 ? "Finalizando…" : "Cancelar · " + own.progress + "%"}
                </button>
              ) : (
                <button
                  className="primary dependency-action"
                  disabled={blocked}
                  onClick={() => run(c, primary)}
                >
                  {primary === "verify" ? (
                    <ShieldCheck size={14} />
                  ) : (
                    <Download size={14} />
                  )}
                  {own ? (own.action === "remove" ? "Removendo…" : "Conferindo…") : labels[primary]}
                </button>
              )}
            </footer>
          </article>
        );
      })}
    </section>
  );
}
