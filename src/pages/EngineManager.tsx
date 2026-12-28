import { SharedComponents, type SharedState } from "../components/SharedComponents";
import { useEffect, useState } from "react";

import {
  Download,
  RefreshCw,
  RotateCcw,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import { EngineMenu, maintain } from "../components/EngineMenu";
import { EngineHistory } from "../components/EngineHistory";
import { EngineCard } from "../components/EngineCard";
import { showNotice } from "../components/ui/AppNotice";
import { ReportFolder } from "./UtilityPages";
import type { EngineHealth, Game, DownloadTask } from "../types";
import "../styles/engine-manager.css";

import {
  request,
  type Module,
  type EngineCatalog,
} from "../hooks/useEngineCatalog";
const description: Record<string, string> = {
  unity: "Versões e hashes do BepInEx e XUnity",
  renpy: "Scripts de integração e registro",
  godot: "Scripts de tradução do Godot 3 e 4",
  rpgmaker: "Plugin JavaScript de MV e MZ",
  unreal: "Script Lua do observador UMG",
};
const size = (n: number) =>
  (n / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " KB";
export function EngineManager({
  catalog,
  shared,
  focus,
  health,
  onRepair,
  onChanged,
  onInstall,
  activeDownload,
  games,
  running,
}: {
  catalog: EngineCatalog;
  shared?: SharedState;
  focus?: { engine: string };
  health: EngineHealth[];
  onRepair?: (engine: string) => Promise<boolean>;
  onChanged?: () => Promise<void>;
  onInstall?: (engine: string) => void;
  activeDownload?: DownloadTask;
  games: Game[];
  running: boolean;
}) {
  const { modules, setModules, busy, setBusy, error, fail } = catalog;
  const [components, setComponents] = useState(focus?.engine === "components");
  useEffect(() => { if (focus) setComponents(focus.engine === "components"); }, [focus]);
  const [history, setHistory] = useState<{ id: string; rollback: boolean }>();
  const selected = modules.find((m) => m.id === history?.id);
  const [message, notify] = useState("");
  const [operation, setOperation] = useState("");
  const pending = activeDownload
    ? activeDownload.name + " · " + activeDownload.detail
    : busy === "auto" || busy === "refresh"
      ? "Consultando atualizações…"
      : busy === "dependency" ? message : busy ? operation : "";
  const [dependencyProgress, reportProgress] = useState<number>();
  const progress = activeDownload?.progress ?? dependencyProgress;
  const percent = progress && progress < 99 ? progress : undefined;
  useEffect(() => {
    if (!focus || components) return;
    const card = document.querySelector<HTMLElement>(
      ".engine-manager [data-highlighted=true]",
    );
    if (!card) return;
    card.scrollIntoView?.({ block: "nearest" });
    (
      card.querySelector<HTMLElement>(
        ".native-controls button:not(:disabled), .module-update:not(:disabled)",
      ) ?? card
    ).focus({ preventScroll: true });
  }, [focus, components]);
  async function maintenance(
    engine: string,
    action: Parameters<typeof maintain>[1],
  ) {
    if (busy || activeDownload) return;
    setOperation(({verify: "Verificando integridade", repair: "Reparando", space: "Calculando espaço", remove: "Preparando desinstalação"})[action] + " · " + engine);
    setBusy("maintenance");
    fail("");
    notify("");
    try {
      const changed = await maintain(
        engine,
        action,
        () => onRepair?.(engine) ?? Promise.resolve(false),
      );
      if (changed) {
        notify(
          engine + (action === "remove" ? " desinstalado." : " reparado."),
        );
      } else notify("");
    } catch (e) {
      notify("");
      fail(String(e));
    } finally {
      if (action === "repair" || action === "remove") {
        try {
          await onChanged?.();
          setModules(await request("list"));
        } catch (e) {
          fail(String(e));
        }
      }
      setBusy("");
    }
  }
  async function run(action: string, m?: Module) {
    if (busy) return;
    if (
      m &&
      action === "remove" &&
      !(await showNotice({
        kind: "delete",
        title: "Remover módulo de " + m.engine + "?",
        message:
          "A versão integrada voltará a ser usada na próxima partida. A cópia baixada e a versão anterior serão removidas. Jogos, modelos e traduções serão preservados.",
        action: "Usar versão integrada",
      }))
    )
      return;
    const verb = action === "repair" ? (m?.broken ? "Reparando" : "Reinstalando")
      : action === "remove" ? "Restaurando versão integrada"
      : action === "rollback" ? "Restaurando versão anterior"
      : m?.update ? "Atualizando" : "Instalando";
    setOperation(m ? verb + " · " + m.engine : "");
    setBusy(m?.id ?? "refresh");
    fail("");
    notify("");
    try {
      const result = await request(action, m?.id);
      setModules(result);
      notify(
        m
          ? m.engine +
              " · versão " +
              result.find((r) => r.id === m.id)?.version +
              " pronta para a próxima partida."
          : components ? "Dependências verificadas." : "Catálogo verificado.",
      );
    } catch (e) {
      fail(
        action === "refresh"
          ? "Não foi possível atualizar o catálogo. " + String(e)
          : String(e),
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="page diagnostics-page engine-manager">
      <header className="page-heading">
        <div>
          <div className="manager-switch">
            <button disabled={busy === "dependency"} aria-pressed={!components} onClick={() => setComponents(false)}>Motores</button>
            <button aria-pressed={components} onClick={() => setComponents(true)}>Dependências
              {!!shared?.count && <b>{shared.count}</b>}
            </button>
          </div>
          <div className="engine-message" role={error ? "alert" : "status"}>
            {!pending && <ShieldCheck size={16} />}
            {pending && <progress className="engine-progress" aria-label={pending} max={100} value={percent} />}
            {pending || error ||
              message ||
              (running
                ? "Encerre as sessões para alterar os módulos."
                : shared?.count || modules.some((m) => m.update)
                  ? "Há atualizações disponíveis. Escolha os módulos para instalar."
                  : modules.some((m) => m.required)
                    ? "Há módulos que exigem uma versão mais recente do aplicativo."
                    : modules.some((m) => m.available)
                      ? "Catálogo assinado · módulos atualizados"
                      : "Instale uma vez e use offline.")}
          </div>
        </div>
        <ReportFolder />
        <button
          className="primary"
          data-tip={components ? "Consultar novas versões das dependências" : "Consultar novas versões dos motores"}
          disabled={!!busy || !!activeDownload}
          onClick={() => run("refresh")}
        >
          <RefreshCw size={15} />
          {["auto", "refresh"].includes(busy)
            ? "Consultando…"
            : "Verificar atualizações"}
        </button>
      </header>
      {components && shared ? <SharedComponents state={shared} reportProgress={reportProgress} blocked={running || !!busy || !!activeDownload} setBusy={setBusy}
        changed={onChanged} notify={notify} fail={fail}/> : <section className="diagnostic-grid">
        {health.map((h) => {
          const m = modules.find((r) => r.engine === h.engine);
          const n = games.filter((g) => g.engine === h.engine).length;
          const lock = running || !!busy || !!activeDownload;
          const download =
            !h.native &&
            m?.available &&
            !m.required &&
            (m.installed || m.broken || m.update);
          return (
            <EngineCard
              key={h.engine}
              health={h}
              highlighted={focus?.engine === h.engine}
              extraInfo={[m && description[m.id], h.native?.names.join(" + ")]
                .filter(Boolean)
                .join(" · ")}
              menu={
                <>
                  <div className="native-controls">
                    {h.native && (
                      <button
                        className="module-install"
                        data-tip={h.native.size ? h.native.names.join(" + ") : "Reutiliza os pacotes compartilhados · sem download"}
                        disabled={
                          !!activeDownload || (!!busy && busy !== "auto")
                        }
                        onClick={() => onInstall?.(h.engine)}
                      >
                        <Download size={14} />
                        {activeDownload?.modelId === "native/" + h.engine
                          ? activeDownload.progress + "%"
                          : !h.native.size
                            ? "Instalar"
                            : "Instalar · " +
                              (h.native.size < 1048576
                                ? size(h.native.size)
                                : (h.native.size / 1048576).toLocaleString(
                                    "pt-BR",
                                    { maximumFractionDigits: 1 },
                                  ) + " MiB")}
                      </button>
                    )}
                    {!h.native && m?.installed && !m.update && !m.broken ? (
                      <span className="module-installed"><ShieldCheck size={14} />Instalado</span>
                    ) : m && download && (
                      <button
                        className={
                          m.update ? "module-update" : "module-install"
                        }
                        disabled={lock}
                        onClick={() => run(m.broken ? "repair" : "install", m)}
                        data-tip={
                          description[m.id] + " · " + size(m.bytes ?? 0)
                        }
                      >
                        <Download size={14} />
                        {busy === m.id
                          ? m.broken ? "Reparando…" : m.update ? "Atualizando…" : "Instalando…"
                          : m.update
                            ? "Atualizar para " + m.available
                            : m.broken
                              ? "Reparar"
                              : "Baixar módulo"}
                      </button>
                    )}
                  </div>
                  <EngineMenu
                    reinstall={m && download && m.installed && !m.broken && !m.update
                      ? () => run("repair", m) : undefined}
                    history={
                      m
                        ? () => setHistory({ id: m.id, rollback: false })
                        : undefined
                    }
                    engine={h.engine}
                    running={running}
                    busy={!!activeDownload || !!busy}
                    run={(action) => maintenance(h.engine, action)}
                  />
                </>
              }
            >
              {m && (
                <div className="module-controls">
                  <div className="module-version" data-tip={description[m.id]}>
                    {h.native?.registered === false ? <span>{h.native.size ? "Instalação pendente" : "Sem download adicional"}</span> : <>
                    <strong>v{m.version}</strong>
                    <span>
                      {m.installed
                        ? "Local"
                        : m.separate
                          ? "Sob demanda"
                          : "Integrada"}
                    </span>
                    <span>{size(m.size)}</span></>}
                    <span>
                      {n} {n === 1 ? "jogo" : "jogos"}
                    </span>
                  </div>
                  {m.update && !m.required && h.native?.registered !== false && (
                    <button
                      className="module-notes"
                      onClick={() => setHistory({ id: m.id, rollback: false })}
                    >
                      Ver alterações
                    </button>
                  )}
                  {m.broken && (
                    <small role="alert">
                      {m.separate
                        ? "Módulo inválido. Repare o motor."
                        : "Módulo inválido. Versão integrada ativa."}
                    </small>
                  )}
                  {m.required && (
                    <small>
                      v{m.available} requer SFTranslator {m.required}.
                    </small>
                  )}
                  {(m.previous ||
                    (!m.separate && (m.installed || m.broken))) && (
                    <div className="module-actions">
                      {m.previous && (
                        <button
                          className="secondary"
                          disabled={lock}
                          data-tip="Voltar à versão anterior"
                          onClick={() =>
                            setHistory({ id: m.id, rollback: true })
                          }
                        >
                          <RotateCcw size={14} />v{m.previous}
                        </button>
                      )}
                      {!m.separate && (m.installed || m.broken) && (
                        <button
                          className="secondary"
                          aria-label={"Remover módulo de " + h.engine}
                          data-tip={"Usar versão integrada " + m.bundled}
                          disabled={lock}
                          onClick={() => run("remove", m)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </EngineCard>
          );
        })}
      </section>}
      {selected && history && (
        <EngineHistory
          m={selected}
          rollback={history.rollback}
          locked={running || !!busy || !!activeDownload}
          close={() => setHistory(undefined)}
          apply={() => {
            setHistory(undefined);
            void run(
              history.rollback
                ? "rollback"
                : selected.broken
                  ? "repair"
                  : "install",
              selected,
            );
          }}
        />
      )}
    </div>
  );
}
