import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  ImagePlus,
  ImageOff,
  Play,
  Settings2,
  Terminal,
  Gamepad2,
} from "lucide-react";
import { saveCover, useCover } from "../hooks/useLibraryMedia";
import type { Game } from "../types";
import { RemoveGameButton } from "./RemoveGameButton";

// Virtualized cards can remount when scrolling. A right-click opens only once.
const consumedPoints = new WeakSet<object>();

export function LibraryPopover({
  label,
  trigger,
  children,
  active = false,
  contextPoint,
  triggerClassName = 'launcher-trigger',
  align = 'end',
}: {
  label: string;
  trigger: ReactNode;
  active?: boolean;
  contextPoint?: {x:number;y:number};
  triggerClassName?: string;
  align?: "start" | "end";
  children: (close: () => void) => ReactNode;
}) {
  const [open, set] = useState(false);
  const pointer = useRef<typeof contextPoint>();
  useLayoutEffect(() => {
    if (contextPoint && !consumedPoints.has(contextPoint)) {
      consumedPoints.add(contextPoint);
      pointer.current = contextPoint;
      set(true);
    }
  }, [contextPoint]);
  const anchor = useRef<HTMLButtonElement>(null),
    box = useRef<HTMLDivElement>(null);
  function close() {
    set(false);
    anchor.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) return;
    const a = anchor.current!,
      b = box.current!;
    const place = () => {
      const point = pointer.current;
      const r = point ? {right:point.x + b.offsetWidth, top:point.y, bottom:point.y} : a.getBoundingClientRect();
      b.style.left =
        Math.max(
          8,
          Math.min(innerWidth - b.offsetWidth - 8, align==="start" && !point ? a.getBoundingClientRect().left : r.right - b.offsetWidth),
        ) + "px";
      b.style.top =
        (r.bottom + 8 + b.offsetHeight > innerHeight
          ? Math.max(8, r.top - b.offsetHeight - 6)
          : r.bottom + 6) + "px";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(b);
    const outside = (e: Event) => {
      const node = e.target as HTMLElement;
      if (
        !b.contains(node) &&
        !a.contains(node) &&
        !node.closest?.(".remove-confirm,.choice-popup")
      )
        set(false);
    };
    const key = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector(".remove-confirm,.choice-popup")
      )
        close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("scroll", outside, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", place);
    b.querySelector("button")?.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("scroll", outside, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", place);
    };
  }, [open, contextPoint, align]);
  return (
    <>
      <button
        className={triggerClassName}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-active={active}
        ref={anchor}
        onClick={() => {pointer.current=undefined; set(!open)}}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            role="dialog"
            aria-label={label}
            className="launcher-pop"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}

export function GameOptions({
  game,
  contextPoint,
  groupActions,
  edit,
  remove,
  notify,
}: {
  game: Game;
  contextPoint?: {x:number;y:number};
  groupActions?: (close:()=>void)=>ReactNode;
  edit: () => void;
  remove: () => void;
  notify: (s: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const save = (file?: File) =>
    void saveCover(game.id, file).catch((e) =>
      notify(
        e instanceof Error ? e.message : "Não foi possível salvar a capa.",
      ),
    );
  return (
    <>
      <input
        hidden
        type="file"
        ref={input}
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) save(file);
          event.target.value = "";
        }}
      />
      <LibraryPopover
        contextPoint={contextPoint}
        label={"Mais opções de " + game.name}
        trigger={<Ellipsis size={19} />}
      >
        {(close) => groupActions ? groupActions(close) : (
          <>
            <button
              onClick={() => {
                close();
                edit();
              }}
            >
              <Settings2 size={16} />
              Configurar jogo
            </button>
            <CoverActions
              id={game.id}
              pick={() => {
                close();
                input.current?.click();
              }}
              reset={() => {
                close();
                save();
              }}
            />
            <RemoveGameButton
              name={game.name}
              onConfirm={() => {
                close();
                remove();
              }}
            />
          </>
        )}
      </LibraryPopover>
    </>
  );
}

function CoverActions({
  id,
  pick,
  reset,
}: {
  id: string;
  pick: () => void;
  reset: () => void;
}) {
  const custom = useCover(id);
  return (
    <>
      <button onClick={pick}>
        <ImagePlus size={16} />
        {custom ? "Trocar capa" : "Escolher capa"}
      </button>
      {custom && (
        <button onClick={reset}>
          <ImageOff size={16} />
          Restaurar capa
        </button>
      )}
    </>
  );
}

export function Artwork({
  game,
  wide = false,
}: {
  game: Game;
  wide?: boolean;
}) {
  const custom = useCover(game.id);
  const src = custom || game.iconData;
  const full = custom || game.iconData?.startsWith("/docs/");
  return (
    <span
      className={"launcher-art" + (wide ? " wide" : "") + (full ? " full" : "")}
      style={{
        backgroundColor:
          "hsl(" +
          Array.from(game.name).reduce(
            (n, c) => (31 * n + c.charCodeAt(0)) % 360,
            0,
          ) +
          " 44% 29%)",
      }}
    >
      {src ? (
        <>
          {wide && !full && <img className="art-blur" alt="" src={src} />}
          <img alt="" className="art-image" src={src} />
        </>
      ) : (
        <Gamepad2 size={wide ? 54 : 24} />
      )}
    </span>
  );
}

const recentCount = 4;

export function RecentGames({
  games,
  running,
  launch,
  console,
}: {
  games: Game[];
  running: (g: Game) => boolean;
  launch: (g: Game) => void;
  console: (g: Game) => void;
}) {
  const [folded, fold] = useState(
    () => localStorage.getItem("sft-recent-folded") === "yes",
  );
  const [offset, set] = useState(0);
  const start = Math.min(offset, Math.max(0, games.length - recentCount));
  if (!games.length) return null;
  return (
    <section className="launcher-recent">
      <div>
        <button
          aria-expanded={!folded}
          onClick={() => {
            fold(!folded);
            localStorage.setItem("sft-recent-folded", folded ? "no" : "yes");
          }}
        >
          Continuar jogando
          <ChevronDown size={16} />
        </button>
        {!folded && games.length > recentCount && (
          <>
            <button
              disabled={!start}
              aria-label="Jogos anteriores"
              onClick={() => set(start - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              disabled={start + recentCount >= games.length}
              aria-label="Próximos jogos"
              onClick={() => set(start + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>
      {!folded && (
        <div className="launcher-banners">
          {games.slice(start, start + recentCount).map((g) => (
            <button
              key={g.id}
              aria-label={(running(g) ? "Retomar sessão de " : "Continuar ") + g.name}
              onClick={() => (running(g) ? console(g) : launch(g))}
            >
              <Artwork game={g} wide />
              <strong>{g.name}</strong>
              <i>
                {running(g) ? (
                  <Terminal size={14} />
                ) : (
                  <Play size={13} fill="currentColor" />
                )}
              </i>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
