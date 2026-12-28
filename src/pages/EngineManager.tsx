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
  const [history, setHistory] = useState<{ id: string; rollback: boolean }>();
  const selected = modules.find((m) => m.id === history?.id);
  const [message, notify] = useState("");
  useEffect(() => {
    if (!focus) return;
    const card = document.querySelector<HTMLElement>(
      ".engine-manager [data-highlighted=true]",
    );
    if (!card) return;
    card.scrollIntoView?.({ block: "nearest" });
    (
      card.querySelector<HTMLElement>(".native-controls button:not(:disabled), .module-update:not(:disabled)") ?? card
    ).focus({ preventScroll: true });
  }, [focus]);
  async function maintenance(
    engine: string,
    action: Parameters<typeof maintain>[1],
  ) {
    setBusy("maintenance");
    fail("");
    notify(
      action === "verify" || action === "repair"
        ? "Conferindo arquivos de " + engine + "…"
        : "Calculando espaço de " + engine + "…",
    );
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
          : "Catálogo verificado.",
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
          <h1>Gerenciador de motores</h1>
          <div className="engine-message" role={error ? "alert" : "status"}>
            <ShieldCheck size={16} />
            {error ||
              message ||
              (running
                ? "Encerre as sessões para alterar os módulos."
                : modules.some((m) => m.update)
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
          disabled={!!busy}
          onClick={() => run("refresh")}
        >
          <RefreshCw size={15} />
          {["auto", "refresh"].includes(busy)
            ? "Consultando…"
            : "Verificar atualizações"}
        </button>
      </header>
      <section className="diagnostic-grid">
        {health.map((h) => {
          const m = modules.find((r) => r.engine === h.engine);
          const n = games.filter((g) => g.engine === h.engine).length;
          const lock = running || !!busy || !!activeDownload;
          const download =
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
                  {h.native && (
                    <div className="native-controls">
                      <button
                        className="primary"
                        disabled={!!activeDownload}
                        onClick={() => onInstall?.(h.engine)}
                      >
                        <Download size={14} />
                        {activeDownload?.modelId === "native/" + h.engine
                          ? activeDownload.progress + "%"
                          : !h.native.size
                            ? "Ativar"
                            : "Instalar · " +
                              (h.native.size / 1048576).toLocaleString(
                                "pt-BR",
                                {
                                  maximumFractionDigits: 1,
                                },
                              ) +
                              " MiB"}
                      </button>
                    </div>
                  )}
                  <EngineMenu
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
                    <strong>v{m.version}</strong>
                    <span>{m.installed ? "Local" : "Integrada"}</span>
                    <span>{size(m.size)}</span>
                    <span>
                      {n} {n === 1 ? "jogo" : "jogos"}
                    </span>
                  </div>
                  {m.update && !m.required && (
                    <button
                      className="module-notes"
                      onClick={() => setHistory({ id: m.id, rollback: false })}
                    >
                      Ver alterações
                    </button>
                  )}
                  {m.broken && (
                    <small role="alert">
                      Módulo inválido. Versão integrada ativa.
                    </small>
                  )}
                  {m.required && (
                    <small>
                      v{m.available} requer SFTranslator {m.required}.
                    </small>
                  )}
                  {(download || m.previous || m.installed || m.broken) && (
                    <div className="module-actions">
                      {download && (
                        <button
                          className={
                            m.update ? "primary module-update" : "secondary"
                          }
                          disabled={lock}
                          onClick={() =>
                            run(
                              m.broken || (m.installed && !m.update)
                                ? "repair"
                                : "install",
                              m,
                            )
                          }
                          data-tip={
                            description[m.id] + " · " + size(m.bytes ?? 0)
                          }
                        >
                          <Download size={14} />
                          {busy === m.id
                            ? "Verificando…"
                            : m.update
                              ? "Atualizar para " + m.available
                              : m.broken
                                ? "Reparar"
                                : m.installed
                                  ? "Reinstalar"
                                  : "Baixar módulo"}
                        </button>
                      )}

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
                      {(m.installed || m.broken) && (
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
      </section>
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
