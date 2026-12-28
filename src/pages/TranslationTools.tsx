import "../styles/translation-center.css";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Pencil,
  ShieldCheck,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { UiSelect } from "../components/LanguageControls";
import { showNotice } from "../components/ui/AppNotice";

type Row = {
  file: string;
  index: number;
  original: string | null;
  translation: string;
};
type Scope = { gameId: string; pair: string };
type Terms = Record<string, string>;
const norm = (s: string) =>
  s
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const pageSize = 30;

function Editor({ scope, busy }: { scope: Scope; busy: boolean }) {
  const [rows, setRows] = useState<Row[]>();
  const [error, fail] = useState("");
  const [search, query] = useState("");
  const [page, go] = useState(0);
  const [editing, edit] = useState<Row>();
  const [value, setValue] = useState("");
  const [saving, save] = useState(false);
  useEffect(() => {
    let live = true;
    invoke<Row[]>("center_rows", scope)
      .then((data) => {
        if (live) setRows(data);
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [scope.gameId, scope.pair]);
  async function commit(row: Row) {
    save(true);
    fail("");
    try {
      await invoke("center_edit", { ...scope, row, value });
      setRows((old) =>
        old?.map((r) => (r === row ? { ...r, translation: value } : r)),
      );
      edit(undefined);
    } catch (e) {
      fail(String(e));
    } finally {
      save(false);
    }
  }
  const needle = norm(search.trim());
  const result = needle
    ? rows?.filter((r) =>
        norm((r.original || "") + " " + r.translation).includes(needle),
      )
    : rows;
  const pages = Math.max(1, Math.ceil((result?.length || 0) / pageSize));
  const current = Math.min(page, pages - 1);
  return (
    <>
      <div className="tc-line">
        <input
          type="search"
          aria-label="Buscar traduções"
          placeholder="Buscar no original ou na tradução…"
          disabled={!!editing}
          value={search}
          onChange={(e) => {
            query(e.target.value);
            go(0);
          }}
        />
        <small>{result?.length.toLocaleString("pt-BR") ?? "…"} registros</small>
        <button
          className="secondary"
          aria-label="Página anterior"
          disabled={!current || !!editing}
          onClick={() => go(current - 1)}
        >
          <ChevronLeft size={15} />
        </button>
        <span>
          {current + 1} / {pages}
        </span>
        <button
          className="secondary"
          aria-label="Próxima página"
          disabled={current + 1 >= pages || !!editing}
          onClick={() => go(current + 1)}
        >
          <ChevronRight size={15} />
        </button>
      </div>
      {error && !editing && <p role="alert">{error}</p>}
      {rows?.some((r) => r.original === null) && (
        <p>
          O cache antigo não guardou alguns originais. Eles aparecem quando a
          frase voltar a ser exibida no jogo.
        </p>
      )}
      <div className="tc-table">
        <div className="tc-row tc-head">
          <span>Original</span>
          <span>Tradução</span>
        </div>
        {!error && !result?.length && (
          <p>
            {!rows
              ? "Lendo traduções…"
              : needle
                ? "Nenhum resultado."
                : "Ainda não há traduções neste fluxo."}
          </p>
        )}
        {result
          ?.slice(current * pageSize, (current + 1) * pageSize)
          .map((row, i) => (
            <div className="tc-row" key={i}>
              <span>
                {row.original ?? (
                  <small>Original indisponível · {row.file.slice(0, 8)}</small>
                )}
              </span>
              {editing === row ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void commit(row);
                  }}
                >
                  <textarea
                    aria-label="Editar tradução"
                    autoFocus
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    rows={3}
                  />
                  <small>
                    Preserve os ícones, variáveis e marcações do original.
                  </small>
                  {error && <p role="alert">{error}</p>}
                  <div className="tc-line">
                    <button
                      type="button"
                      className="secondary"
                      disabled={saving}
                      onClick={() => {
                        edit(undefined);
                        fail("");
                      }}
                    >
                      Cancelar
                    </button>
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        saving ||
                        !value.trim() ||
                        value === row.translation
                      }
                    >
                      <Check size={14} />
                      Salvar
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <span>{row.translation}</span>
                  <button
                    className="secondary"
                    aria-label={"Editar " + (row.original || row.file)}
                    data-tip="Editar tradução"
                    disabled={busy || !!editing}
                    onClick={() => {
                      edit(row);
                      setValue(row.translation);
                    }}
                  >
                    <Pencil size={14} />
                  </button>
                </>
              )}
            </div>
          ))}
      </div>
    </>
  );
}

function Glossary({ scope, global }: { scope: Scope; global: boolean }) {
  const [terms, setTerms] = useState<Terms>();
  const [term, setTerm] = useState("");
  const [target, setTarget] = useState("");
  const [protect, setProtect] = useState(false);
  const [error, fail] = useState("");
  const [saving, save] = useState(false);
  useEffect(() => {
    let live = true;
    invoke<Terms>("center_terms", { ...scope, global })
      .then((data) => {
        if (live) setTerms(data);
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [scope.gameId, scope.pair, global]);
  async function persist(changes: Terms) {
    save(true);
    fail("");
    try {
      setTerms(
        await invoke<Terms>("center_terms", { ...scope, global, changes }),
      );
      setTerm("");
      setTarget("");
      setProtect(false);
    } catch (e) {
      fail(String(e));
    } finally {
      save(false);
    }
  }
  const key = term.trim();
  return (
    <>
      <p>
        As regras valem para novas traduções neste fluxo e diferenciam
        maiúsculas de minúsculas. O glossário do jogo tem prioridade. Inclua o
        artigo para manter a concordância, como “the door” → “a porta”.
      </p>
      <form
        className="tc-line tc-terms"
        onSubmit={(e) => {
          e.preventDefault();
          if (terms)
            void persist({ ...terms, [key]: protect ? key : target.trim() });
        }}
      >
        <input
          aria-label="Termo original"
          placeholder="Termo original"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <input
          aria-label="Tradução obrigatória"
          placeholder="Tradução obrigatória"
          disabled={protect}
          value={protect ? term : target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <button
          className="secondary"
          type="button"
          aria-pressed={protect}
          onClick={() => setProtect(!protect)}
        >
          <ShieldCheck size={15} />
          Não traduzir
        </button>
        <button
          className="primary"
          disabled={!terms || !key || (!protect && !target.trim()) || saving}
        >
          {terms && Object.prototype.hasOwnProperty.call(terms, key)
            ? "Atualizar"
            : "Adicionar"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="tc-table">
        {!error && !Object.keys(terms || {}).length && (
          <p>
            {terms ? "Nenhuma regra neste glossário." : "Carregando regras…"}
          </p>
        )}
        {Object.entries(terms || {}).map(([word, to]) => (
          <div key={word} className="tc-row">
            <span>{word}</span>
            <span>{to === word ? "Não traduzir" : to}</span>
            <div className="tc-line">
              <button
                className="secondary"
                disabled={saving}
                aria-label={"Editar " + word}
                onClick={() => {
                  setTerm(word);
                  setTarget(to);
                  setProtect(word === to);
                }}
              >
                <Pencil size={14} />
              </button>
              <button
                className="secondary batch-delete"
                disabled={saving}
                aria-label={"Excluir " + word}
                onClick={async () => {
                  if (
                    !(await showNotice({
                      kind: "delete",
                      title: "Excluir regra?",
                      message: word,
                      action: "Excluir",
                    }))
                  )
                    return;
                  const changes = { ...terms };
                  delete changes[word];
                  void persist(changes);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Backup({
  scope,
  busy,
  name,
  refresh,
}: {
  scope: Scope;
  busy: boolean;
  name: string;
  refresh: () => void;
}) {
  const [status, setStatus] = useState("");
  const [saving, save] = useState(false);
  async function run(importing: boolean) {
    if (
      importing &&
      !(await showNotice({
        kind: "warning",
        title: "Restaurar backup de " + name + "?",
        message:
          "Ao selecionar um backup compatível, você substituirá as traduções e o glossário deste jogo no fluxo " +
          scope.pair.toUpperCase().replace(/_/g, " → ") +
          ".",
        detail:
          "Exporte uma cópia antes de continuar. Selecione apenas arquivos de confiança.",
        action: "Escolher backup",
      }))
    )
      return;
    save(true);
    setStatus("");
    try {
      const path = await invoke<string | null>("center_backup", {
        ...scope,
        importing,
      });
      if (path) {
        setStatus(importing ? "Backup restaurado." : "Backup salvo em " + path);
        if (importing) refresh();
      }
    } catch (e) {
      setStatus(String(e));
    } finally {
      save(false);
    }
  }
  return (
    <section className="tc-backup">
      <h2>Backup de {name}</h2>
      <p>
        Inclui as traduções e o glossário do jogo no fluxo selecionado. Os
        modelos, os saves e as regras globais ficam de fora.
      </p>
      <div className="tc-line">
        <button
          className="primary"
          disabled={busy || saving}
          onClick={() => run(false)}
        >
          <ArrowDownToLine size={16} />
          Exportar JSON
        </button>
        <button
          className="secondary"
          disabled={busy || saving}
          onClick={() => run(true)}
        >
          <ArrowUpFromLine size={16} />
          Restaurar backup
        </button>
      </div>
      {status && <p role="status">{status}</p>}
    </section>
  );
}

export function TranslationTools({
  tab,
  items,
  selected,
  select,
  active,
  refresh,
}: {
  tab: string;
  items: { id: string; name: string; pairs: string[]; image?: string }[];
  selected: string;
  select: (id: string) => void;
  active: string[];
  refresh: () => void;
}) {
  const [pair, setPair] = useState("");
  const [global, setGlobal] = useState(false);
  const item = items.find((i) => i.id === selected) ?? items[0];
  if (!item) return <p>Configure um jogo e escolha os idiomas para começar.</p>;
  const flow = item.pairs.includes(pair) ? pair : item.pairs[0];
  const scope = { gameId: item.id, pair: flow };
  const busy = active.includes(item.id);
  return (
    <section className="tc-tools">
      <div className="tc-line tc-picker">
        <UiSelect
          ariaLabel="Jogo"
          value={item.id}
          options={items.map((i) => ({
            value: i.id,
            label: i.name,
            image: i.image,
          }))}
          onChange={(id) => {
            select(id);
            setPair("");
          }}
        />
        <UiSelect
          ariaLabel="Fluxo de idiomas"
          value={flow}
          options={item.pairs.map((p) => ({
            value: p,
            label: p.toUpperCase().replace(/_/g, " → "),
          }))}
          onChange={setPair}
        />
        {tab === "Glossário" && (
          <>
            <button
              className="secondary"
              aria-pressed={!global}
              onClick={() => setGlobal(false)}
            >
              Este jogo
            </button>
            <button
              className="secondary"
              aria-pressed={global}
              onClick={() => setGlobal(true)}
            >
              Global
            </button>
          </>
        )}
      </div>
      {busy && (
        <p>
          {tab === "Glossário"
            ? "Novas regras serão carregadas na próxima sessão."
            : "Encerre o jogo para editar ou fazer backup."}
        </p>
      )}
      {tab === "Traduções" ? (
        <Editor key={item.id + flow} scope={scope} busy={busy} />
      ) : tab === "Glossário" ? (
        <Glossary key={item.id + flow + global} scope={scope} global={global} />
      ) : (
        <Backup
          key={item.id + flow}
          scope={scope}
          busy={busy}
          name={item.name}
          refresh={refresh}
        />
      )}
    </section>
  );
}
