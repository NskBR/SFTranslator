import { useEffect, useState, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CheckCircle2, AlertCircle, Languages, RefreshCw } from "lucide-react";
import { Artwork } from "../components/LibraryTools";
import type { Game } from "../types";

type MetricsSnapshot = {
  translatedWords: number;
  workedGames: number;
  failedGames: number;
  wordsByGame?: Record<string, number>;
  failedIds?: string[];
};
const format = (value: number) => value.toLocaleString("pt-BR");

export function MetricsPage({ games, demo }: { games: Game[]; demo: boolean }) {
  const [metrics, setMetrics] = useState<MetricsSnapshot>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("Todos");
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    setBusy(true);
    try {
      const data = demo
        ? {
            translatedWords: 17120,
            workedGames: 2,
            failedGames: 1,
            wordsByGame: {
              "demo-hollow": 10420,
              "demo-moon": 6700,
              "demo-stray": 0,
            },
            failedIds: ["demo-stray"],
          }
        : await invoke<MetricsSnapshot>("translation_metrics");
      if (request === generation.current) {
        setMetrics(data);
        setError("");
      }
    } catch (e) {
      if (request === generation.current) setError(String(e));
    } finally {
      if (request === generation.current) setBusy(false);
    }
  }, [demo]);
  useEffect(() => {
    void load();
    if (demo) return;
    let timer: number | undefined;
    const off = listen("metrics-updated", () => {
      if (!timer)
        timer = window.setTimeout(() => {
          timer = undefined;
          void load();
        }, 1000);
    });
    return () => {
      generation.current++;
      clearTimeout(timer);
      void off.then((stop) => stop());
    };
  }, [load, demo]);
  const worked = metrics?.workedGames ?? 0,
    failed = metrics?.failedGames ?? 0,
    total = worked + failed;
  const failures = new Set(metrics?.failedIds);
  const entries = games
    .map((game) => ({
      game,
      count: metrics?.wordsByGame?.[game.id] ?? 0,
      failed: failures.has(game.id),
    }))
    .filter((item) => item.failed || item.count > 0)
    .sort((a, b) => b.count - a.count);
  const rows = entries.filter(
    (item) =>
      filter === "Todos" ||
      (item.failed ? filter === "Falhas" : filter === "Com tradução"),
  );
  const max = entries[0]?.count || 1;
  return (
    <section className="page insights">
      <header>
        <h1>Métricas</h1>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void load()}
        >
          <RefreshCw size={15} />
          Atualizar
        </button>
      </header>
      {error && (
        <p role="alert">Não foi possível carregar as métricas. {error}</p>
      )}
      <div className="insight-totals">
        <article>
          <Languages />
          <span>Palavras traduzidas</span>
          <strong>{metrics ? format(metrics.translatedWords) : "—"}</strong>
        </article>
        <article>
          <CheckCircle2 />
          <span>Jogos com tradução</span>
          <strong>{metrics ? format(worked) : "—"}</strong>
        </article>
        <article>
          <AlertCircle />
          <span>Jogos com falha</span>
          <strong>{metrics ? format(failed) : "—"}</strong>
        </article>
      </div>
      <div className="insight-ratio">
        <span>Resultados registrados</span>
        <div>
          <i style={{ width: total ? (worked / total) * 100 + "%" : "0%" }} />
          <i style={{ width: total ? (failed / total) * 100 + "%" : "0%" }} />
        </div>
        <b>
          {total
            ? Math.round((worked / total) * 100) + "% com tradução"
            : "Sem registros"}
        </b>
      </div>
      <div className="insight-library">
        <header>
          <h2>Jogos da biblioteca</h2>
          <div>
            {["Todos", "Com tradução", "Falhas"].map((name) => (
              <button
                key={name}
                aria-pressed={name === filter}
                onClick={() => setFilter(name)}
              >
                {name}
              </button>
            ))}
          </div>
        </header>
        <div className="insight-rows">
          {rows.map(({ game, count, failed }) => (
            <article key={game.id}>
              <Artwork game={game} />
              <div>
                <strong data-tip={game.name}>{game.name}</strong>
                <small>{game.engine}</small>
              </div>
              <div className="insight-bar">
                <i style={{ width: (count / max) * 100 + "%" }} />
              </div>
              <b>
                {format(count)} {count === 1 ? "palavra" : "palavras"}
              </b>
              <span data-failed={failed}>
                {failed ? (
                  <AlertCircle size={15} />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                {failed ? "Falha" : "Traduziu"}
              </span>
            </article>
          ))}
          {!rows.length && !error && (
            <p>
              {!metrics
                ? "Carregando…"
                : !entries.length
                  ? "Os jogos aparecem aqui após uma tradução ou falha registrada."
                  : "Nenhum jogo nesta categoria."}
            </p>
          )}
        </div>
      </div>
      <small>
        Os totais incluem jogos removidos. O resultado de cada jogo reflete a
        última tradução ou falha registrada.
      </small>
    </section>
  );
}
