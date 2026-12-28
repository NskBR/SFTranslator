import { useEffect, useRef, useState } from "react";
import { Download, RotateCcw, X, Sparkles, Plus, Wrench } from "lucide-react";
import { EngineLogo } from "./EngineCard";
import type { Module } from "../hooks/useEngineCatalog";
import "../styles/engine-history.css";

const groups = [
  ["improvements", "Melhorias", Sparkles],
  ["additions", "Adições", Plus],
  ["fixes", "Correções", Wrench],
] as const;
type Entry = { version: string } & Partial<
  Record<(typeof groups)[number][0], string[]>
>;
const validVersion = /^\d+\.\d+\.\d+$/;
const compare = (a: string, b: string) =>
  a.localeCompare(b, "en", { numeric: true });
function entries(raw: unknown): Entry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is Entry =>
      !!e &&
      typeof e.version === "string" &&
      validVersion.test(e.version) &&
      groups.every(
        ([key]) =>
          e[key] === undefined ||
          (Array.isArray(e[key]) &&
            e[key].every(
              (s: unknown) =>
                typeof s === "string" && s.trim() && s.length <= 500,
            )),
      ) &&
      groups.some(([key]) => e[key]?.length),
  );
}
function Changes({ entry }: { entry?: Entry }) {
  if (!entry) return <p>Notas indisponíveis para esta versão.</p>;
  return (
    <>
      {groups.map(([key, name, Icon]) => {
        const items = entry[key];
        return items?.length ? (
          <section key={key} className={key}>
            <h4>
              <Icon size={15} />
              {name}
              <span>{items.length}</span>
            </h4>
            <ul>
              {items.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </>
  );
}
export function EngineHistory({
  m,
  rollback,
  locked,
  close,
  apply,
}: {
  m: Module;
  rollback: boolean;
  locked: boolean;
  close: () => void;
  apply: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal?.();
    return () => el.close?.();
  }, []);
  const notes = entries(m.changelog);
  const target = rollback ? m.previous : m.available;
  const [selection, select] = useState(m.update ? m.available : m.version);
  const versions = [
    ...new Set(
      [
        m.version,
        m.available,
        m.previous,
        ...notes.map((n) => n.version),
      ].filter((v): v is string => !!v),
    ),
  ].sort((a, b) => compare(b, a));
  const reverting = rollback && target && compare(target, m.version) < 0;
  const affected = target
    ? versions.filter((v) =>
        reverting
          ? compare(v, target) > 0 && compare(v, m.version) <= 0
          : compare(v, m.version) > 0 && compare(v, target) <= 0,
      )
    : [];
  return (
    <dialog
      ref={dialog}
      className="engine-history"
      aria-labelledby="history-name"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <header>
          <div className="history-logo">
            <EngineLogo engine={m.engine} />
          </div>
          <div>
            <h2 id="history-name">
              {m.engine} · {rollback ? "Trocar versão" : "Histórico de versões"}
            </h2>
            <p>
              Instalada · v{m.version}
              {target && target !== m.version && (
                <>
                  {" "}
                  <span>→</span> {rollback ? "Restaurar" : "Disponível"} · v
                  {target}
                </>
              )}
            </p>
          </div>
          <button aria-label="Fechar histórico" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {rollback ? (
          <div className="history-diff">
            <strong>
              {reverting
                ? "Alterações que deixarão de valer"
                : "Alterações que voltarão a valer"}
            </strong>
            {affected.map((v) => (
              <div key={v}>
                <h3>v{v}</h3>
                <Changes entry={notes.find((n) => n.version === v)} />
              </div>
            ))}
          </div>
        ) : (
          <div className="history-body">
            <nav aria-label="Versões do motor">
              {versions.map((v) => (
                <button
                  key={v}
                  aria-pressed={selection === v}
                  onClick={() => select(v)}
                >
                  v{v}
                  {v === m.version ? (
                    <small>Instalada</small>
                  ) : v === m.available ? (
                    <small>Disponível</small>
                  ) : v === m.previous ? (
                    <small>Anterior</small>
                  ) : null}
                </button>
              ))}
            </nav>
            <div key={selection} className="history-content">
              <Changes entry={notes.find((n) => n.version === selection)} />
            </div>
          </div>
        )}
        <footer>
          <span>
            {m.required && !rollback
              ? "Requer SFTranslator " + m.required
              : rollback || m.update
                ? "A troca vale para a próxima partida."
                : "Versão instalada · v" + m.version}
          </span>
          <button className="secondary" onClick={close}>
            {rollback ? "Cancelar" : "Fechar"}
          </button>
          {(rollback || (m.update && !m.required && selection === target)) && (
            <button className="primary" disabled={locked} onClick={apply}>
              {rollback ? <RotateCcw size={15} /> : <Download size={15} />}
              {rollback ? "Trocar versão" : "Atualizar para " + target}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
