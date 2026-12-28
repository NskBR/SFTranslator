import {
  Artwork,
  GameOptions,
  RecentGames,
  LibraryPopover,
} from "../components/LibraryTools";
import { useWordCounts } from "../hooks/useLibraryMedia";
import { ListChecks, Trash2, RefreshCw, FolderSearch, ChevronDown, FileSearch, Star, SlidersHorizontal, ArrowRight } from "lucide-react";
import { useState } from "react";
import { VirtualDownloadList } from "../components/VirtualItems";
import { useGameSelection } from "../hooks/useGameSelection";
import {
  ArrowDown,
  Gamepad2,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Square,
  Terminal,
} from "../components/icons";
import type { Game } from "../types";
import { LanguageFlag, UiSelect } from "../components/LanguageControls";
import { isTestOnlyGame } from "../engines";

export type LibrarySortKey = "lastLaunch" | "addedAt" | "name";
export type LibrarySort = { key: LibrarySortKey; direction: "asc" | "desc" };
export type LibraryView = "list" | "grid";

const sortOptions: { value: LibrarySortKey; label: string }[] = [
  { value: "lastLaunch", label: "Última execução" },
  { value: "addedAt", label: "Data de adição" },
  { value: "name", label: "Nome" },
];

type InstallState = "pending" | "installed" | "unavailable" | "unconfigured";

function installationState(
  game: Game,
  engineAvailable?: boolean,
): { kind: InstallState; label: string } {
  const detail = game.integrationStatus || "";
  if (engineAvailable === false)
    return { kind: "unavailable", label: "Motor indisponível" };
  if (
    /bloquead|incompatível|incompativel|parcial|ambígu|ambiguo/i.test(detail) ||
    game.status === "Atenção"
  ) {
    return { kind: "unavailable", label: "Instalação bloqueada" };
  }
  if (game.status === "Em desenvolvimento")
    return { kind: "unavailable", label: "Jogo ainda não compatível" };
  if (
    !game.modelInstalled ||
    !game.targetLanguage ||
    game.status === "Novo" ||
    game.status === "Modelo necessário"
  ) {
    return { kind: "unconfigured", label: "Não configurado" };
  }
  if (game.status === "Instalação pendente")
    return { kind: "pending", label: "Inicie para instalar" };
  return {
    kind: "installed",
    label: game.status === "Em teste" ? "Pronto para teste" : "Instalado",
  };
}

const names = new Intl.DisplayNames("pt-BR", { type: "language" });
function language(code: string) {
  if (!code) return "—";
  try {
    const name =
      names.of(code === "pb" ? "pt" : code === "zt" ? "zh-Hant" : code) ?? code;
    return name[0].toUpperCase() + name.slice(1);
  } catch {
    return code.toUpperCase();
  }
}
function ago(date?: string) {
  if (!date) return "Nunca iniciado";
  const d = new Date(date),
    now = new Date(),
    mins = Math.floor((+now - +d) / 60000);
  if (!Number.isFinite(mins)) return "Nunca iniciado";
  const days = Math.round(
    (+new Date(now.toDateString()) - +new Date(d.toDateString())) / 86400000,
  );
  return days > 30
    ? d.toLocaleDateString("pt-BR")
    : days > 1
      ? "Há " + days + " dias"
      : days === 1
        ? "Ontem"
        : mins >= 60
          ? "Há " + Math.floor(mins / 60) + " h"
          : mins > 0
            ? "Há " + mins + " min"
            : "Agora";
}
export function LibraryPage({
  notify,
  missingIds,
  onLocate,
  games,
  allGames = games,
  newIds,
  onSeen,
  hasGames,
  engineNames,
  engineAvailability,
  filter,
  setFilter,
  sort,
  setSort,
  view,
  onViewChange,
  query,
  setQuery,
  onAddGame,
  onScanFolder,
  onRescan,
  onSelect,
  onLaunch,
  onStop,
  onDelete,
  onRemoveMany,
  activeGameId,
  activeGameIds,
  onConsole,
}: {
  notify: (message: string) => void;
  games: Game[];
  allGames?: Game[];
  newIds?: ReadonlySet<string>;
  onSeen?: (id: string) => void;
  hasGames: boolean;
  engineNames: string[];
  engineAvailability: Record<string, boolean>;
  filter: string;
  setFilter: (value: string) => void;
  sort: LibrarySort;
  setSort: (value: LibrarySort) => void;
  view: LibraryView;
  onViewChange: (value: LibraryView) => void;
  query: string;
  setQuery: (value: string) => void;
  onAddGame: () => void;
  onScanFolder: () => void;
  onRescan?: () => void;
  onSelect: (game: Game) => void;
  onLaunch: (game: Game) => void;
  onStop: (game: Game) => void;
  onDelete: (game: Game) => void;
  onRemoveMany?: (games: Game[]) => Promise<boolean>;
  missingIds?: ReadonlySet<string>;
  onLocate?: (game: Game) => void;
  activeGameId?: string;
  activeGameIds?: string[];
  onConsole: (game: Game) => void;
}) {
  const changeSortKey = (key: LibrarySortKey) =>
    setSort({ key, direction: key === "name" ? "asc" : "desc" });
  const toggleSortDirection = () =>
    setSort({ ...sort, direction: sort.direction === "asc" ? "desc" : "asc" });

  const words = useWordCounts();
  const [tab, choose] = useState("Todos"),
    [lang, setLang] = useState(""),
    [state, setState] = useState("");
  const [favorites, setFavorites] = useState(
    () =>
      new Set(
        Object.keys(localStorage)
          .filter(
            (k) => k.startsWith("sft-fav:") && localStorage.getItem(k) === "1",
          )
          .map((k) => k.slice(8)),
      ),
  );
  function toggleFavorite(id: string) {
    const next = new Set(favorites);
    if (next.has(id)) {
      next.delete(id);
      localStorage.removeItem("sft-fav:" + id);
    } else {
      next.add(id);
      localStorage.setItem("sft-fav:" + id, "1");
    }
    setFavorites(next);
  }
  const running = (g: Game) =>
    g.id === activeGameId || !!activeGameIds?.includes(g.id);
  const favorite = (g: Game) => favorites.has(g.id);
  const status = (g: Game) =>
    missingIds?.has(g.id) && !running(g)
      ? "missing"
      : running(g)
        ? "installed"
        : installationState(g, engineAvailability[g.engine]).kind;
  const subset = games.filter(
    (g) =>
      (!lang || g.sourceLanguage === lang) && (!state || status(g) === state),
  );
  const groups: Record<string, Game[]> = {
    Todos: subset,
    Favoritos: subset.filter(favorite),
    Instalados: subset.filter((g) => status(g) === "installed"),
    Pendentes: subset.filter((g) => status(g) !== "installed"),
  };
  // Keep the hovered card stationary until the pointer leaves its actions.
  const [heldId, hold] = useState<string>();
  const pinned = (g: Game) => g.id === heldId || newIds?.has(g.id);
  const visible = newIds?.size || heldId
    ? [...groups[tab].filter(pinned), ...groups[tab].filter(g => !pinned(g))]
    : groups[tab];
  const { ids, selected, select, selectAll, clear, removeSelected } = useGameSelection(visible, onRemoveMany);
  const [context, setContext] = useState<{ id: string; x: number; y: number }>();
  const groupActions = (close: () => void) => (
    <>
      <strong>{selected.length} de {visible.length} selecionados</strong>
      <button disabled={selected.length === visible.length} onClick={() => {close(); selectAll();}}>Selecionar todos · Ctrl+A</button>
      <button disabled={!selected.length} onClick={() => {close(); clear();}}>Desmarcar todos · Esc</button>
      {!!selected.length && <>
        <button onClick={() => {close(); favoriteSelection(true);}}><Star size={15}/>Favoritar</button>
        <button onClick={() => {close(); favoriteSelection(false);}}>Desfavoritar</button>
        <button className="batch-delete" disabled={selected.some(running)}
          data-tip={selected.some(running) ? "Encerre os jogos selecionados primeiro" : undefined}
          onClick={() => {close(); void removeSelected();}}>
          <Trash2 size={15}/>Remover da biblioteca · Del
        </button>
      </>}
    </>
  );
  function favoriteSelection(add: boolean) {
    const next = new Set(favorites);
    for (const {id} of selected) {
      if (add) { next.add(id); localStorage.setItem("sft-fav:" + id, "1"); }
      else { next.delete(id); localStorage.removeItem("sft-fav:" + id); }
    }
    setFavorites(next);
    clear();
  }
  const recent = allGames
    .filter((g) => g.lastLaunch && ["installed", "pending"].includes(status(g)))
    .sort((a, b) => Date.parse(b.lastLaunch!) - Date.parse(a.lastLaunch!));
  const filters = Number(filter !== "Todos") + Number(!!lang) + Number(!!state);
  const reset = () => {
    setLang("");
    setState("");
    setFilter("Todos");
    choose("Todos");
    setQuery("");
  };
  return (
    <div className="page library-page launcher">
      <h1 className="sr-only">Biblioteca</h1>
      <div className="library-header">
        <label className="search">
          <span className="library-search-icon">
            <Search size={16} />
          </span>
          <input
            aria-label="Buscar na biblioteca"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar jogos..."
          />
        </label>
        <div className="library-actions">
          {hasGames && onRemoveMany && <LibraryPopover label="Selecionar jogos"
            triggerClassName={`layout-switch selection-trigger ${selected.length ? "active" : ""}`}
            trigger={<><ListChecks size={18}/>{!!selected.length && <small>{selected.length}</small>}</>}>
            {groupActions}
          </LibraryPopover>}
          <LibraryPopover
            label="Filtros"
            active={!!filters}
            trigger={
              <>
                <SlidersHorizontal size={16} />
                Filtros{filters ? " · " + filters : ""}
              </>
            }
          >
            {(close) => (
              <>
                <strong>Motor</strong>
                <UiSelect
                  ariaLabel="Filtrar por motor"
                  value={filter}
                  options={[
                    { value: "Todos", label: "Todos os motores" },
                    ...engineNames.map((name) => ({
                      value: name,
                      label: name,
                    })),
                  ]}
                  onChange={setFilter}
                />
                <strong>Idioma original</strong>
                <UiSelect
                  ariaLabel="Idioma original"
                  value={lang}
                  options={[
                    { value: "", label: "Todos os idiomas" },
                    ...Array.from(
                      new Set([...games.map((g) => g.sourceLanguage), lang]),
                    )
                      .filter(Boolean)
                      .map((value) => ({ value, label: language(value) })),
                  ]}
                  onChange={setLang}
                />
                <strong>Estado</strong>
                <UiSelect
                  ariaLabel="Estado"
                  value={state}
                  options={[
                    ["", "Todos os estados"],
                    ["installed", "Instalado"],
                    ["pending", "Inicie para instalar"],
                    ["missing", "Executável ausente"],
                    ["unconfigured", "Não configurado"],
                    ["unavailable", "Indisponível"],
                  ].map(([value, label]) => ({ value, label }))}
                  onChange={setState}
                />
                <button
                  onClick={() => {
                    reset();
                    close();
                  }}
                >
                  Limpar filtros
                </button>
              </>
            )}
          </LibraryPopover>
          <LibraryPopover
            label="Adicionar jogo"
            triggerClassName="primary add-game-button"
            trigger={<><Plus size={16} />Adicionar jogo<ChevronDown size={14} /></>}
          >
            {(close) => (
              <>
                <button onClick={() => { close(); onAddGame(); }}>
                  <FileSearch size={16} />Adicionar executável
                </button>
                <button onClick={() => { close(); onScanFolder(); }}>
                  <FolderSearch size={16} />Escanear pasta
                </button>
                {onRescan && (
                  <button onClick={() => { close(); onRescan(); }}>
                    <RefreshCw size={16} />Escanear novamente
                  </button>
                )}
              </>
            )}
          </LibraryPopover>
          <button
            className={`layout-switch ${view === "list" ? "active" : ""}`}
            onClick={() => onViewChange("list")}
            data-tip="Visualização em lista"
            aria-label="Visualização em lista"
          >
            <List size={18} />
          </button>
          <button
            className={`layout-switch ${view === "grid" ? "active" : ""}`}
            onClick={() => onViewChange("grid")}
            data-tip="Visualização em grade"
            aria-label="Visualização em grade"
          >
            <LayoutGrid size={18} />
          </button>
        </div>
      </div>
      {hasGames && (
        <>
          <RecentGames
            games={recent}
            running={running}
            launch={onLaunch}
            console={onConsole}
          />
          <nav className="launcher-tabs" aria-label="Categorias de jogos">
            {Object.entries(groups).map(([name, items]) => (
              <button
                key={name}
                aria-pressed={tab === name}
                onClick={() => choose(name)}
              >
                {name}
                <small>{items.length}</small>
              </button>
            ))}
            <div className="library-sort">
              <UiSelect
                variant="library"
                ariaLabel="Ordenar biblioteca"
                value={sort.key}
                options={sortOptions}
                onChange={changeSortKey}
              />
              <button
                type="button"
                className="sort-direction"
                onClick={toggleSortDirection}
                data-tip={
                  sort.key === "name"
                    ? sort.direction === "asc"
                      ? "A–Z; inverter ordem"
                      : "Z–A; inverter ordem"
                    : sort.direction === "desc"
                      ? "Mais recentes primeiro; inverter ordem"
                      : "Mais antigos primeiro; inverter ordem"
                }
                aria-label="Inverter ordem"
              >
                <ArrowDown
                  size={16}
                  className={sort.direction === "asc" ? "ascending" : ""}
                />
              </button>
            </div>
          </nav>
        </>
      )}
      {visible.length === 0 ? (
        hasGames ? (
          <section className="empty-card library-empty">
            <Search size={30} />
            <h2>Nenhum jogo encontrado</h2>
            <button className="secondary" onClick={reset}>
              Mostrar todos os jogos
            </button>
          </section>
        ) : (
          <section className="empty-card library-empty">
            <div className="empty-art">
              <div />
              <Gamepad2 size={38} />
            </div>
            <h2>Nenhum jogo na biblioteca</h2>
            <p>
              Em “Adicionar jogo”, escolha um executável ou escaneie uma pasta
              para importar vários jogos de uma vez.
            </p>
            <div className="empty-steps">
              <div>
                <b>1</b>
                <span>
                  <strong>Selecione o jogo</strong>
                  <small>Escolha o executável principal.</small>
                </span>
              </div>
              <div>
                <b>2</b>
                <span>
                  <strong>Defina o fluxo</strong>
                  <small>Use um modelo instalado ou baixe outro.</small>
                </span>
              </div>
              <div>
                <b>3</b>
                <span>
                  <strong>Inicie e traduza</strong>
                  <small>Acompanhe tudo pelo console interno.</small>
                </span>
              </div>
            </div>
          </section>
        )
      ) : (
        <section className={`game-grid view-${view}`}>
          <VirtualDownloadList
            items={visible}
            view={view}
            renderItem={(game) => {
              const isNew = newIds?.has(game.id);
              const isRunning =
                game.id === activeGameId || activeGameIds?.includes(game.id);
              const missing = missingIds?.has(game.id) && !isRunning;
              const install = installationState(
                game,
                engineAvailability[game.engine],
              );
              return (
                <article
                  className={`launcher-card ${missing ? "absent" : ""}`}
                  key={game.id}
                  tabIndex={0}
                  data-picked={ids.has(game.id) ? selected.length > 1 ? "multi" : "single" : undefined}
                  onKeyDown={event => {
                    if (event.target === event.currentTarget && (event.key === " " || event.key === "Enter")) {
                      event.preventDefault();
                      select(game.id, event);
                    }
                  }}
                  onContextMenu={event => {
                    if (!event.currentTarget.contains(event.target as Node)) return;
                    event.preventDefault();
                    if (!ids.has(game.id)) select(game.id, {ctrlKey:false,metaKey:false,shiftKey:false});
                    setContext({id:game.id,x:event.clientX,y:event.clientY});
                  }}
                  onPointerMove={isNew ? () => {
                    hold(game.id);
                    onSeen?.(game.id);
                  } : undefined}
                  onPointerLeave={heldId === game.id ? () => hold(undefined) : undefined}
                  onClickCapture={isNew ? () => onSeen?.(game.id) : undefined}
                  data-tip={
                    install.kind === "unavailable"
                      ? game.integrationStatus
                      : undefined
                  }
                  onClick={event => {
                    if (!(event.target as Element).closest("button,input")) select(game.id,event);
                  }}
                  onDoubleClick={event => {
                    if (!(event.target as Element).closest("button,input") && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                      if (isRunning) onConsole(game);
                      else onSelect(game);
                    }
                  }}
                >
                  <Artwork game={game} wide={view === "grid"} />
                  <div
                    className="launcher-details"
                    data-tip={game.executablePath}
                  >
                    <div>
                      <strong>{game.name}</strong>
                      {isNew && <small className="new-game-badge">NOVO</small>}
                      <small>
                        {game.engine}
                        {game.engine === "RPG Maker" && game.runtime
                          ? " · " + game.runtime
                          : ""}
                      </small>
                    </div>
                    <div className="launcher-langs">
                      {!game.targetLanguage
                        ? "Sem tradução configurada"
                        : (game.flowMode === "chain"
                            ? [game.sourceLanguage, "en", game.targetLanguage]
                            : [game.sourceLanguage, game.targetLanguage]
                          ).map((code, i) => (
                            <span key={i}>
                              {i > 0 && <ArrowRight size={13} />}
                              <LanguageFlag code={code} name={language(code)} />
                              <span>{language(code)}</span>
                            </span>
                          ))}
                    </div>
                  </div>
                  <div className="launcher-status">
                    <span>
                      <i
                        className={
                          "dot " +
                          (missing ? "" : isRunning ? "running" : install.kind)
                        }
                      />
                      {missing
                        ? "Executável ausente"
                        : isRunning
                          ? "Em execução"
                          : install.kind === "pending"
                            ? "Pendente"
                            : install.label}
                    </span>
                    <small>
                      {missing
                        ? "Localize o jogo"
                        : !isRunning && install.kind === "pending"
                          ? install.label
                          : words[game.id] != null
                            ? words[game.id].toLocaleString("pt-BR") +
                              (words[game.id] === 1 ? " palavra" : " palavras")
                            : game.engine === "RPG Maker"
                              ? ""
                              : game.runtime || ""}
                    </small>
                  </div>
                  <time
                    data-tip={
                      game.lastLaunch
                        ? new Date(game.lastLaunch).toLocaleString("pt-BR")
                        : undefined
                    }
                  >
                    {ago(game.lastLaunch)}
                  </time>
                  <div className="launcher-actions">
                    <button
                      aria-label={"Favoritar " + game.name}
                      aria-pressed={favorite(game)}
                      data-tip={
                        favorite(game) ? "Remover dos favoritos" : "Favoritar"
                      }
                      onClick={() => toggleFavorite(game.id)}
                    >
                      <Star
                        size={17}
                        fill={favorite(game) ? "currentColor" : "none"}
                      />
                    </button>
                    {missing ? (
                      <button
                        className="launch"
                        onClick={() => onLocate?.(game)}
                      >
                        <FileSearch size={15} />
                        Localizar
                      </button>
                    ) : isRunning ? (
                      <>
                        <button
                          data-tip="Abrir console"
                          aria-label={"Console de " + game.name}
                          onClick={() => onConsole(game)}
                        >
                          <Terminal size={17} />
                        </button>
                        <button
                          className="stop"
                          aria-label={"Encerrar " + game.name}
                          data-tip="Encerrar jogo"
                          onClick={() => onStop(game)}
                        >
                          <Square size={13} fill="currentColor" />
                        </button>
                      </>
                    ) : !game.targetLanguage && !isTestOnlyGame(game) ? (
                      <button className="launch" onClick={() => onLaunch(game)}
                        aria-label={"Configurar " + game.name}>
                        <SlidersHorizontal size={14} />
                        Configurar
                      </button>
                    ) : (
                      <button
                        className="launch"
                        onClick={() => onLaunch(game)}
                        aria-label={"Iniciar " + game.name}
                        data-tip={
                          isTestOnlyGame(game)
                            ? "Abrir para teste, sem tradução"
                            : install.label
                        }
                      >
                        <Play size={14} fill="currentColor" />
                        Jogar
                      </button>
                    )}
                    <GameOptions
                      contextPoint={context?.id === game.id ? context : undefined}
                      groupActions={onRemoveMany && ids.has(game.id) && selected.length > 1 ? groupActions : undefined}
                      game={game}
                      edit={() => onSelect(game)}
                      remove={() => onDelete(game)}
                      notify={notify}
                    />
                  </div>
                </article>
              );
            }}
          />
        </section>
      )}
    </div>
  );
}
