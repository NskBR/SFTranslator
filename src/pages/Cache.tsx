import {useState} from "react";
import type { Game } from "../types";
import { FolderOpen, RotateCcw, FileSearch } from "lucide-react";
export type Check = {
  id: string;
  error?: string;
  missing: boolean;
  ready: boolean;
  bytes: number;
  installable: boolean;
};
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
  const [query,setQuery]=useState("");
  const matches=games.filter(g=>g.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return (
    <div className="page cache-page">
      <header className="page-heading">
        <div><h1>Cache de traduções</h1><p>Use Alterar .exe para manter as traduções ao atualizar um jogo.</p></div>
        <input type="search" aria-label="Buscar cache por jogo" placeholder="Buscar jogo…" value={query} onChange={e=>setQuery(e.target.value)}/>
      </header>
      <div>
        {!games.length && (
          <p>Adicione um jogo à biblioteca para gerenciar as traduções.</p>
        )}
        {games.length>0&&!matches.length&&<p>Nenhum jogo encontrado.</p>}
        {matches.map((g) => {
          const c = checks.find((x) => x.id === g.id),
            busy = active.includes(g.id);
          return (
            <article key={g.id}>
              {g.iconData && <img src={g.iconData} alt="" />}
              <div>
                <strong>{g.name}</strong>
                <small data-tip={g.executablePath}>{g.executablePath}</small>
                <small>
                  {g.engine} ·{" "}
                  {g.targetLanguage
                    ? [
                        g.sourceLanguage,
                        ...(g.flowMode === "chain" ? ["en"] : []),
                        g.targetLanguage,
                      ]
                        .join(" → ")
                        .toUpperCase()
                    : "Sem fluxo"}{" "}
                  ·{" "}
                  {c
                    ? new Intl.NumberFormat("pt-BR", {
                        maximumFractionDigits: 1,
                      }).format(c.bytes / 1024) + " KB"
                    : "…"}{" "}
                  ·{" "}
                  {!c
                    ? "Verificando"
                    : c.error
                      ? "Cache indisponível"
                      : busy
                        ? "Em execução"
                        : c?.missing
                          ? "Executável ausente"
                          : c?.ready
                            ? "Instalado"
                            : c?.installable
                              ? "Instalação pendente"
                              : "Verifique a configuração"}
                </small>
              </div>
              {c?.installable && !c.ready && !c.missing && g.modelInstalled && (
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
                data-tip="Abrir pasta"
                aria-label={"Abrir cache de " + g.name}
                onClick={() => open(g)}
              >
                <FolderOpen size={16} />
              </button>
              <button
                className="secondary"
                data-tip="Limpar este fluxo"
                aria-label={"Limpar cache de " + g.name}
                disabled={busy || !g.targetLanguage}
                onClick={() => clear(g)}
              >
                <RotateCcw size={16} />
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
