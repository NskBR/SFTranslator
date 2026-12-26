import { useState } from "react";
import {
  ChevronRight,
  Download,
  Gamepad2,
  Search,
  Trash2,
} from "../components/icons";
import type { Game, TranslationModel } from "../types";
import { LanguageFlag } from "../components/LanguageControls";

function usesModel(game: Game, model: TranslationModel) {
  const pair = (from: string, to: string) =>
    model.fromCode === from && model.toCode === to;
  const via = game.intermediateLanguage || "en";
  return game.flowMode === "chain"
    ? pair(game.sourceLanguage, via) || pair(via, game.targetLanguage)
    : pair(game.sourceLanguage, game.targetLanguage);
}

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function Models({
  models,
  games,
  onOpenGame,
  onDelete,
  onDownload,
  downloading = [],
}: {
  models: TranslationModel[];
  games: Game[];
  onOpenGame: (game: Game) => void;
  onDelete: (model: TranslationModel) => void;
  downloading?: string[];
  onDownload: (model: TranslationModel) => Promise<boolean>;
}) {
  const [catalog, setCatalog] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState("");
  const installed = models.filter((m) => m.installed);
  const available = models.filter((m) => !m.installed);
  const terms = normalize(query.trim()).split(/\s+/);
  const rows = (catalog ? available : installed)
    .map((model) => ({
      model,
      users: catalog ? [] : games.filter((g) => usesModel(g, model)),
    }))
    .filter(({ model: m }) => {
      const searchable = normalize(
        [m.fromName, m.fromCode, m.toName, m.toCode].join(" "),
      );
      return terms.every((t) => searchable.includes(t));
    })
    .sort(
      (a, b) =>
        b.users.length - a.users.length ||
        a.model.fromName.localeCompare(b.model.fromName) ||
        a.model.toName.localeCompare(b.model.toName),
    );

  return (
    <div className="page models-page">
      <header className="model-tools">
        <div className="compact-switch" role="group" aria-label="Modelos">
          {["Instalados", "Catálogo"].map((name, i) => (
            <button
              key={name}
              aria-pressed={catalog === Boolean(i)}
              onClick={() => {
                setCatalog(Boolean(i));
                setExpanded("");
                setQuery("");
              }}
            >
              {name}
              <small>{i ? available.length : installed.length}</small>
            </button>
          ))}
        </div>
        <label>
          <Search size={15} />
          <input
            type="search"
            placeholder="Buscar por idioma…"
            aria-label="Buscar por idioma"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </header>
      <section
        className="model-rows"
        aria-label={catalog ? "Modelos disponíveis" : "Modelos instalados"}
      >
        {rows.map(({ model: m, users }) => {
          const pair = m.fromName + " → " + m.toName;
          return (
            <article key={m.id} className="model-card">
              <div className="pair-row">
                <strong>
                  <LanguageFlag code={m.fromCode} name={m.fromName} />
                  {m.fromName}
                </strong>
                <ChevronRight size={16} />
                <strong>
                  <LanguageFlag code={m.toCode} name={m.toName} />
                  {m.toName}
                </strong>
                <small>v{m.version}</small>
                {catalog ? (
                  <button
                    className="secondary"
                    disabled={downloading.includes(m.id)}
                    aria-label={
                      (downloading.includes(m.id) ? "Baixando " : "Baixar ") +
                      pair
                    }
                    onClick={() => void onDownload(m)}
                  >
                    <Download size={15} />
                    {downloading.includes(m.id) ? "Baixando…" : "Baixar"}
                  </button>
                ) : (
                  <>
                    <button
                      className="pair-users"
                      disabled={!users.length}
                      aria-expanded={expanded === m.id}
                      onClick={() => setExpanded(expanded === m.id ? "" : m.id)}
                    >
                      {users.length === 0
                        ? "Sem uso"
                        : users.length === 1
                          ? "1 jogo"
                          : users.length + " jogos"}
                      {users.length > 0 && <ChevronRight size={14} />}
                    </button>
                    <button
                      className="model-delete"
                      aria-label={"Excluir " + pair}
                      data-tip="Excluir modelo"
                      onClick={() => onDelete(m)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
              </div>
              {expanded === m.id && users.length > 0 && (
                <div className="pair-games">
                  {users.map((g) => (
                    <button key={g.id} onClick={() => onOpenGame(g)}>
                      {g.iconData ? (
                        <img src={g.iconData} alt="" />
                      ) : (
                        <Gamepad2 size={15} />
                      )}
                      {g.name}
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}
        {!rows.length && (
          <div className="pair-empty">
            {query.trim() ? (
              "Nenhum modelo encontrado"
            ) : !models.length ? (
              "Catálogo indisponível"
            ) : catalog ? (
              "Todos os modelos estão instalados"
            ) : (
              <>
                Nenhum modelo instalado
                <button className="primary" onClick={() => setCatalog(true)}>
                  Ver catálogo
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
