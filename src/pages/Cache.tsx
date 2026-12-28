import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { TranslationTools } from "./TranslationTools";
import {
  BookOpen,
  Languages,
  Archive,
  ChartColumn,
  ChevronDown,
  Database,
  FolderOpen,
  RotateCcw,
  FileSearch,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { showNotice } from "../components/ui/AppNotice";
import type { Game } from "../types";
import "../styles/cache-management.css";

export type Check = {
  id: string;
  error?: string;
  missing: boolean;
  ready: boolean;
  bytes: number;
  installable: boolean;
};

type Entry = {
  id: string;
  name?: string;
  engine?: string;
  pairs: string[];
  bytes: number;
  files: number;
};
type Details = {
  entries: number;
  words: number;
  unique: number;
  top: [string, number][];
  unreadable: number;
  translated: number;
  failed: number | null;
  latency?: number | null;
  samples?: number;
};
const count = (n: number) => n.toLocaleString("pt-BR");
const size = (n: number) =>
  n < 1024
    ? n + " B"
    : (n / (n >= 1048576 ? 1048576 : 1024)).toLocaleString("pt-BR", {
        maximumFractionDigits: 1,
      }) + (n >= 1048576 ? " MB" : " KB");

function CacheDetails({ entry }: { entry: Entry }) {
  const [data, setData] = useState<Details>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    invoke<Details>("cache_details", { gameId: entry.id })
      .then((value) => {
        if (live) setData(value);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [entry.id]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Analisando traduções…</p>;
  return (
    <section className="cache-insights">
      <dl>
        {[
          ["Traduções salvas", count(data.entries)],
          ["Palavras no cache", count(data.words)],
          ["Palavras distintas", count(data.unique)],
          ["Traduzidas no histórico", count(data.translated)],
          [
            "Com falha no histórico",
            data.failed == null ? "Sem dados" : count(data.failed),
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        Tempo médio por solicitação ao tradutor ·{" "}
        {data.latency == null
          ? "Ainda sem medições"
          : count(data.latency) +
            " ms em " +
            count(data.samples ?? 0) +
            " solicitações"}
      </p>
      <div className="cache-frequency">
        <strong>Mais frequentes no cache</strong>
        {data.top.length
          ? data.top.map(([word, n]) => (
              <span key={word}>
                {word} <b>× {count(n)}</b>
              </span>
            ))
          : "Sem palavras registradas"}
      </div>
      <p>
        {entry.files} arquivo(s) ·{" "}
        {entry.pairs
          .map((p) => p.toUpperCase().replace(/_/g, " → "))
          .join(" · ")}
      </p>
      <p>
        O tempo considera as solicitações medidas, sem acertos de cache. O
        histórico soma palavras de todas as sessões. Só entram falhas informadas
        pelo tradutor. Limpar o cache mantém o histórico.
      </p>
      {data.unreadable > 0 && (
        <p role="alert">
          Leitura parcial. Arquivos não lidos: {data.unreadable}.
        </p>
      )}
    </section>
  );
}

export function Cache({
  games,
  checks,
  active,
  locate,
  clear,
  open,
  launch,
}: {
  games: Game[];
  checks: Check[];
  active: string[];
  locate: (g: Game) => void;
  clear: (g: Game) => void;
  open: (g: Game) => void;
  launch: (g: Game) => void;
}) {
  const [tab, setTab] = useState("Visão geral");
  const [selected, select] = useState("");
  const tabs = [
    ["Visão geral", ChartColumn],
    ["Traduções", Languages],
    ["Glossário", BookOpen],
    ["Backup", Archive],
  ] as const;
  const [query, setQuery] = useState("");
  const [expanded, expand] = useState("");
  const [entries, setEntries] = useState<Entry[]>();
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);
  const [deleting, setDeleting] = useState("");
  useEffect(() => {
    let live = true;
    invoke<Entry[]>("cache_inventory")
      .then((rows) => {
        if (live) setEntries(rows);
      })
      .catch((e) => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [revision, checks, active]);
  async function erase(row: Entry, name: string) {
    if (
      !(await showNotice({
        kind: "delete",
        title: "Excluir todo o cache de “" + name + "”?",
        message:
          "Todas as traduções salvas deste jogo serão apagadas em todos os idiomas. Na próxima partida, o tradutor vai recomeçar do zero.",
        detail:
          "Esta ação é irreversível. O cadastro, os arquivos do jogo, os modelos e o histórico de métricas serão preservados.",
        action: "Excluir todas as traduções",
      }))
    )
      return;
    setDeleting(row.id);
    setError("");
    try {
      await invoke("delete_game_cache", { gameId: row.id });
      if (expanded === row.id) expand("");
    } catch (e) {
      setError(String(e));
    } finally {
      setDeleting("");
      reload((r) => r + 1);
    }
  }
  const byId = new Map(games.map((g) => [g.id, g]));
  const rows = (entries ?? [])
    .map((entry) => {
      const game = byId.get(entry.id);
      return {
        entry,
        game,
        name: game?.name || entry.name || "Cache " + entry.id.slice(0, 8),
      };
    })
    .filter((row) =>
      row.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const choices = new Map(
    (entries ?? []).map((e) => [
      e.id,
      {
        id: e.id,
        name: e.name || "Cache " + e.id.slice(0, 8),
        pairs: e.pairs,
        image: byId.get(e.id)?.iconData,
      },
    ]),
  );
  for (const g of games) {
    const pair =
      g.sourceLanguage && g.targetLanguage
        ? [
            g.sourceLanguage,
            ...(g.flowMode === "chain" ? [g.intermediateLanguage || "en"] : []),
            g.targetLanguage,
          ]
            .join("_")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "_")
        : "";
    const pairs = Array.from(
      new Set([pair, ...(choices.get(g.id)?.pairs ?? [])].filter(Boolean)),
    );
    if (pairs.length)
      choices.set(g.id, { id: g.id, name: g.name, pairs, image: g.iconData });
  }
  const items = Array.from(choices.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR"),
  );
  return (
    <div className="page cache-page">
      <header className="page-heading">
        <div>
          <h1>Centro de traduções</h1>
        </div>
        {tab === "Visão geral" && (
          <input
            type="search"
            aria-label="Buscar cache por jogo"
            placeholder="Buscar jogo…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <button
          className="secondary"
          aria-label="Atualizar cache"
          data-tip="Atualizar"
          onClick={() => {
            setError("");
            reload((r) => r + 1);
          }}
        >
          <RefreshCw size={16} />
        </button>
      </header>
      <nav className="tc-tabs" aria-label="Centro de traduções">
        {tabs.map(([title, Icon]) => (
          <button
            key={title}
            aria-pressed={tab === title}
            onClick={() => setTab(title)}
          >
            <Icon size={16} />
            {title}
          </button>
        ))}
      </nav>
      {tab !== "Visão geral" ? (
        <TranslationTools
          key={tab === "Backup" ? tab : tab + ":" + revision}
          tab={tab}
          selected={selected}
          select={select}
          items={items}
          active={active}
          refresh={() => reload((v) => v + 1)}
        />
      ) : (
        <div>
          {error && <p role="alert">{error}</p>}
          {!error && !rows.length && (
            <p>
              {!entries
                ? "Carregando…"
                : entries.length
                  ? "Nenhum jogo encontrado."
                  : "As traduções salvas aparecerão aqui após a primeira partida."}
            </p>
          )}
          {rows.map(({ entry, game: g, name }) => {
            const c = checks.find((x) => x.id === entry.id),
              busy = active.includes(entry.id) || deleting === entry.id;
            const shown = expanded === entry.id;
            return (
              <article key={entry.id} className="cache-item">
                <button
                  className="cache-summary"
                  aria-expanded={shown}
                  aria-label={"Estatísticas de " + name}
                  onClick={() => {
                    select(entry.id);
                    expand(shown ? "" : entry.id);
                  }}
                >
                  {g?.iconData ? (
                    <img src={g.iconData} alt="" />
                  ) : (
                    <Database size={28} />
                  )}
                  <span>
                    <strong>{name}</strong>
                    <small>
                      {g?.engine || entry.engine || "Arquivo local"} ·{" "}
                      {size(entry.bytes)} ·{" "}
                      {entry.pairs.length === 1
                        ? entry.pairs[0].toUpperCase().replace(/_/g, " → ")
                        : entry.pairs.length + " fluxos"}
                    </small>
                    <small data-tip={g?.executablePath}>
                      {!g
                        ? "Fora da biblioteca"
                        : busy
                          ? "Em uso"
                          : c?.missing
                            ? "Executável ausente"
                            : c?.error
                              ? "Cache indisponível"
                              : g.executablePath}
                    </small>
                  </span>
                  <ChevronDown size={16} />
                </button>
                {g && (
                  <>
                    {c?.installable &&
                      !c.ready &&
                      !c.missing &&
                      g.modelInstalled && (
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => launch(g)}
                        >
                          Instalar e iniciar
                        </button>
                      )}
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => locate(g)}
                    >
                      <FileSearch size={15} />
                      Alterar .exe
                    </button>
                    <button
                      className="secondary"
                      disabled={!g.targetLanguage}
                      data-tip="Abrir pasta do fluxo atual"
                      aria-label={"Abrir cache de " + name}
                      onClick={() => open(g)}
                    >
                      <FolderOpen size={16} />
                    </button>
                    <button
                      className="secondary"
                      disabled={busy || !g.targetLanguage}
                      data-tip="Limpar apenas o fluxo atual"
                      aria-label={"Limpar cache de " + name}
                      onClick={() => clear(g)}
                    >
                      <RotateCcw size={16} />
                    </button>
                  </>
                )}
                <button
                  className="secondary batch-delete"
                  disabled={busy || !!deleting}
                  data-tip="Excluir cache de todos os idiomas"
                  aria-label={"Excluir todo o cache de " + name}
                  onClick={() => erase(entry, name)}
                >
                  <Trash2 size={16} />
                </button>
                {shown && (
                  <button
                    className="secondary"
                    onClick={() => setTab("Traduções")}
                  >
                    <Languages size={15} />
                    Ver traduções
                  </button>
                )}
                {shown && (
                  <CacheDetails
                    key={entry.id + ":" + revision + ":" + entry.bytes}
                    entry={entry}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
