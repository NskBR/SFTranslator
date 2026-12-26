import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { startScan, type Preview, type Progress } from "../hooks/useAutoScan";
import { invoke } from "@tauri-apps/api/core";
import { FolderSearch, X } from "lucide-react";
import { Artwork } from "./LibraryTools";
import type { Game } from "../types";
import "../styles/folder-import.css";

const languages = new Intl.DisplayNames(["pt-BR"], { type: "language" });
function language(game: Game) {
  const code = game.detectedLanguage;
  if (!code || (game.languageConfidence ?? 0) < 0.8) return "Idioma incerto";
  return languages.of(code === "pb" ? "pt-BR" : code) ?? code;
}

export function FolderImport({
  initial,
  onlyNew = false,
  folder,
  onClose,
  onImported,
}: {
  folder: string;
  initial?: Preview;
  onlyNew?: boolean;
  onClose: () => void;
  onImported: (added: Game[], skipped: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [progress, setProgress] = useState<Progress>();
  const [preview, setPreview] = useState<Preview | undefined>(initial);
  const [selected, setSelected] = useState(
    () => new Set(initial?.games.map((g) => g.executablePath)),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    if (initial) return () => el.close();
    let closed = false;
    let running: ReturnType<typeof startScan> | undefined;
    const timer = setTimeout(async () => {
      try {
        running = startScan(folder, setProgress, onlyNew);
        const result = await running.result;
        if (closed) return;
        setPreview(result);
        setSelected(new Set(result.games.map((g) => g.executablePath)));
      } catch (e) {
        if (!closed) setError(String(e));
      } finally {
        running = undefined;
      }
    }, 0);
    return () => {
      closed = true;
      clearTimeout(timer);
      running?.cancel();
      el.close();
    };
  }, [folder, initial, onlyNew]);

  async function submit() {
    if (saving || !selected.size) return;
    setSaving(true);
    setError("");
    try {
      const added = await invoke<Game[]>("import_scanned_games", {
        executablePaths: [...selected],
      });
      onImported(added, selected.size - added.length);
    } catch (e) {
      setError(String(e));
      setSaving(false);
    }
  }
  const games = preview?.games ?? [];
  const all = games.length > 0 && selected.size === games.length;
  return createPortal(
    <dialog
      className="folder-import"
      ref={dialog}
      aria-labelledby="folder-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
    >
      <header>
        <FolderSearch size={22} />
        <div>
          <h2 id="folder-title">
            {onlyNew ? "Buscar novos executáveis" : "Importar jogos"}
          </h2>
          <small title={folder}>{folder}</small>
        </div>
        <button aria-label="Fechar" disabled={saving} onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      {!preview && !error && (
        <section role="status">
          <strong>
            {progress?.checking
              ? "Identificando jogos…"
              : "Procurando executáveis…"}
          </strong>
          <progress
            max={progress?.files || 1}
            value={progress?.checking ? progress.checked : undefined}
          />
          <small>
            {progress?.checking
              ? progress.checked +
                " de " +
                progress.files +
                " executáveis · Jogos encontrados: " +
                progress.found
              : "Pastas verificadas: " + (progress?.folders ?? 0)}
          </small>
        </section>
      )}
      {preview && (
        <>
          <section>
            {games.length ? (
              <label>
                <input
                  type="checkbox"
                  ref={(node) => {
                    if (node) node.indeterminate = !all && selected.size > 0;
                  }}
                  checked={all}
                  disabled={saving}
                  onChange={() =>
                    setSelected(
                      new Set(all ? [] : games.map((g) => g.executablePath)),
                    )
                  }
                />
                Selecionar todos{" "}
                <small>
                  {selected.size} de {games.length}
                </small>
              </label>
            ) : (
              <strong>Nenhum jogo novo reconhecido nesta pasta.</strong>
            )}
            {!!preview.unchanged && (
              <small>Sem alterações: {preview.unchanged}</small>
            )}
            {!!preview.duplicates && (
              <small>Já na biblioteca: {preview.duplicates}</small>
            )}
            {!!preview.inaccessible && (
              <small>Itens sem acesso: {preview.inaccessible}</small>
            )}
          </section>
          {games.length > 0 && (
            <div className="folder-games">
              {games.map((game) => (
                <label key={game.id}>
                  <input
                    type="checkbox"
                    aria-label={game.name}
                    disabled={saving}
                    checked={selected.has(game.executablePath)}
                    onChange={() =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(game.executablePath))
                          next.add(game.executablePath);
                        return next;
                      })
                    }
                  />
                  <Artwork game={game} />
                  <span>
                    <strong>{game.name}</strong>
                    <small title={game.executablePath}>
                      {game.executablePath}
                    </small>
                  </span>
                  <span>
                    <strong>
                      {game.engine}{" "}
                      {game.suggestedRpgMakerFamily ||
                        (game.runtime !== game.engine && game.runtime)}
                    </strong>
                    <small>{language(game)}</small>
                  </span>
                </label>
              ))}
            </div>
          )}
        </>
      )}
      {error && <section role="alert">{error}</section>}
      <footer>
        {!!games.length && (
          <small>Configure a tradução de cada jogo depois de importar.</small>
        )}
        <button className="secondary" disabled={saving} onClick={onClose}>
          {!games.length && (preview || error) ? "Fechar" : "Cancelar"}
        </button>
        {!!games.length && (
          <button
            className="primary"
            disabled={saving || !selected.size}
            onClick={submit}
          >
            {saving ? "Importando…" : "Importar (" + selected.size + ")"}
          </button>
        )}
      </footer>
    </dialog>,
    document.body,
  );
}
