import { useEffect, useState, useRef, useLayoutEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  History,
  GripVertical,
  Eye,
  Layers,
  MessageSquareText,
  Settings2,
  X,
  Pin,
} from "lucide-react";
import logo from "../assets/sf-dialogue.svg";
import "../styles/game-overlay.css";

type Pins = {
  metrics: boolean;
  text: boolean;
  large: boolean;
};
export type Snapshot = {
  name: string;
  engine: string;
  flow: string;
  key: string;
  open: boolean;
  words: number;
  failed: number;
  latency: number | null;
  warning: boolean;
  seconds?: number;
  alert?: string;
  pins: Pins;
  history: [string, string][];
};
type Action = { original?: boolean; pins?: Pins; close?: boolean };

export function GameOverlay() {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const busy = useRef(false);
  async function request(args: Action = {}) {
    if (args.pins) setData((prev) => prev && { ...prev, pins: args.pins! });
    const id = ++sequence.current;
    busy.current = true;
    try {
      const result = await invoke<Snapshot>("overlay_data", args);
      if (id === sequence.current) {
        setData(result);
        setError("");
      }
    } catch (e) {
      if (id === sequence.current) setError(String(e));
    } finally {
      if (id === sequence.current) busy.current = false;
    }
  }
  useEffect(() => {
    void request();
    const timer = setInterval(() => {
      if (!busy.current) void request();
    }, 450);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") void request({ close: true });
    };
    const refresh = () => void request();
    window.addEventListener("sf-overlay-mode", refresh);
    window.addEventListener("keydown", escape);
    return () => {
      clearInterval(timer);
      window.removeEventListener("sf-overlay-mode", refresh);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  if (!data) return error ? <div role="alert">{error}</div> : null;
  return (
    <OverlayView
      data={data}
      change={(args) => void request(args)}
      error={error}
    />
  );
}
const tabs = [
  ["Sessão", Layers],
  ["Histórico", History],
  ["Ajustes", Settings2],
] as const;
type Point = { x: number; y: number };
function Floating({
  id,
  editing,
  children,
}: {
  id: string;
  editing: boolean;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Point | undefined>(undefined);
  const [point, setPoint] = useState<Point>();
  useLayoutEffect(() => {
    const el = root.current!;
    const fit = () => {
      const maxX = Math.max(0, innerWidth - el.offsetWidth),
        maxY = Math.max(0, innerHeight - el.offsetHeight);
      const start =
        id === "menu"
          ? { x: Math.min(maxX, Math.max(380, maxX / 2)), y: maxY / 2 }
          : { x: 14, y: id === "metrics" ? 14 : 109 };
      let next = start;
      try {
        const saved = JSON.parse(
          localStorage.getItem("sft.hud." + id) || "null",
        );
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y))
          next = { x: saved.x * maxX, y: saved.y * maxY };
      } catch {}
      setPoint({
        x: Math.min(maxX, Math.max(next.x, 0)),
        y: Math.min(maxY, Math.max(next.y, 0)),
      });
    };
    fit();
    const watcher =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    watcher?.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      watcher?.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [id]);
  return (
    <div
      ref={root}
      className={"sft-float sft-float-" + id}
      style={{ left: point?.x, top: point?.y }}
      onPointerDown={(e) => {
        if (
          !editing ||
          e.button !== 0 ||
          (e.target as HTMLElement).closest("button") ||
          (id === "menu" && !(e.target as HTMLElement).closest("header"))
        )
          return;
        const el = e.currentTarget;
        drag.current = {
          x: e.clientX - el.offsetLeft,
          y: e.clientY - el.offsetTop,
        };
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const el = e.currentTarget;
        setPoint({
          x: Math.max(
            0,
            Math.min(innerWidth - el.offsetWidth, e.clientX - drag.current.x),
          ),
          y: Math.max(
            0,
            Math.min(innerHeight - el.offsetHeight, e.clientY - drag.current.y),
          ),
        });
      }}
      onLostPointerCapture={(e) => {
        if (!drag.current) return;
        drag.current = undefined;
        const el = e.currentTarget;
        try {
          localStorage.setItem(
            "sft.hud." + id,
            JSON.stringify({
              x: el.offsetLeft / Math.max(1, innerWidth - el.offsetWidth),
              y: el.offsetTop / Math.max(1, innerHeight - el.offsetHeight),
            }),
          );
        } catch {}
      }}
    >
      {children}
    </div>
  );
}

const opacityKey = "sft.hud.opacity";
const defaultOpacity = { menu: 97, metrics: 97, text: 97 };
const panels = [
  ["menu", "Menu", 35],
  ["metrics", "Métricas", 0],
  ["text", "Traduções", 0],
] as const;

function readOpacity() {
  const values = { ...defaultOpacity };
  try {
    const saved = JSON.parse(localStorage.getItem(opacityKey) ?? "null");
    for (const [id, , min] of panels) {
      const value = saved?.[id];
      if (Number.isInteger(value) && value >= min && value <= 100)
        values[id] = value;
    }
  } catch {
    /* Local storage can be unavailable. */
  }
  return values;
}

export function OverlayView({
  data: d,
  change,
  error,
}: {
  data: Snapshot;
  change: (args: Action) => void;
  error?: string;
}) {
  const [tab, setTab] = useState(0);
  const pins = d.pins;
  const latest = d.history[0]?.[1] || "Aguardando tradução…";
  const latency = d.latency == null ? "—" : d.latency + " ms";
  const words = d.words.toLocaleString("pt-BR") + " palavras";
  const flow = d.flow + (d.warning ? " · Confira o idioma" : "");
  const seconds = d.seconds ?? 0;
  const elapsed =
    Math.floor(seconds / 60) +
    " min " +
    String(seconds % 60).padStart(2, "0") +
    " s";
  const lines = d.history.slice(0, 8);
  const [layout, reset] = useState(0);
  const [opacity, setOpacity] = useState(readOpacity);
  function background(id: keyof typeof opacity) {
    return { "--sft-opacity": opacity[id] + "%" } as React.CSSProperties;
  }
  function updateOpacity(next: typeof opacity) {
    setOpacity(next);
    try {
      localStorage.setItem(opacityKey, JSON.stringify(next));
    } catch {
      /* Keep the current session usable. */
    }
  }
  function option(
    id: keyof Pins,
    title: string,
    value: string,
    Icon: typeof Pin,
  ) {
    return (
      <button
        className="sft-option"
        key={id}
        role="switch"
        aria-label={title}
        aria-checked={pins[id]}
        onClick={() => change({ pins: { ...pins, [id]: !pins[id] } })}
      >
        <Icon size={19} />
        <span>
          <strong>{title}</strong>
          <small>{value}</small>
        </span>
        <i />
      </button>
    );
  }
  return (
    <div className="sft-plane" data-editing={d.open} key={layout}>
      {pins.metrics && (
        <Floating id="metrics" editing={d.open}>
          <aside
            className="sft-hud"
            style={background("metrics")}
            aria-label="Métricas"
          >
            <div>
              <Activity size={15} />
              {flow} · {elapsed}
              {d.open && <GripVertical size={14} />}
            </div>
            <div>
              {words} · {d.failed} com falha · {latency}
            </div>
          </aside>
        </Floating>
      )}
      {pins.text && (
        <Floating id="text" editing={d.open}>
          <aside
            className="sft-hud"
            style={background("text")}
            aria-label="Traduções recentes"
          >
            <div>
              <MessageSquareText size={15} />
              Traduções recentes · {flow}
              {d.open && <GripVertical size={14} />}
            </div>
            {lines.length ? (
              lines.map(([, line], i) => (
                <p key={i} className={pins.large ? "large" : ""}>
                  {line}
                </p>
              ))
            ) : (
              <p>Aguardando tradução…</p>
            )}
          </aside>
        </Floating>
      )}
      {d.open && (
        <Floating id="menu" editing>
          <section
            className="sft-menu"
            style={background("menu")}
            aria-label="SFTranslator"
          >
            <header>
              <img src={logo} alt="" />
              <div>
                <strong>SFTranslator</strong>
                <small>
                  {d.name} · {d.engine} · {d.flow}
                </small>
              </div>
              <button
                aria-label="Fechar menu"
                onClick={() => change({ close: true })}
              >
                <X size={18} />
              </button>
            </header>
            <nav>
              {tabs.map(([title, Icon], i) => (
                <button
                  key={title}
                  aria-pressed={tab === i}
                  onClick={() => setTab(i)}
                >
                  <Icon size={15} />
                  {title}
                </button>
              ))}
            </nav>
            <main>
              {(error || d.alert) && <p role="alert">{error || d.alert}</p>}
              {d.warning && (
                <p role="alert">
                  O idioma do jogo parece diferente do fluxo selecionado.
                  Confira o idioma no jogo ou altere o fluxo no SFTranslator.
                </p>
              )}
              {tab === 0 && (
                <>
                  <h3>
                    <Pin size={14} /> Ative e arraste os painéis sobre o jogo
                  </h3>

                  {option(
                    "metrics",
                    "Métricas da sessão",
                    words + " · " + latency + " · " + elapsed,
                    Activity,
                  )}
                  {option(
                    "text",
                    "Últimas 8 traduções",
                    latest,
                    MessageSquareText,
                  )}
                  {d.engine === "Unity" && (
                    <button
                      className="sft-option"
                      onClick={() => change({ original: true })}
                    >
                      <Eye size={19} />
                      <span>
                        <strong>Alternar original e tradução</strong>
                        <small>Fecha o menu e envia Alt + T ao XUnity.</small>
                      </span>
                    </button>
                  )}
                </>
              )}
              {tab === 1 && (
                <>
                  <h3>Últimas traduções desta sessão</h3>
                  {!d.history.length && (
                    <p>
                      Nenhuma tradução recebida. O histórico mostra os textos
                      enviados pelo motor ao console.
                    </p>
                  )}
                  {d.history.map(([a, b], i) => (
                    <article key={i}>
                      <small>{a}</small>
                      <strong>{b}</strong>
                    </article>
                  ))}
                </>
              )}
              {tab === 2 && (
                <>
                  <div className="sft-opacity">
                    <h3>
                      Opacidade do fundo
                      <button onClick={() => updateOpacity(defaultOpacity)}>
                        Restaurar opacidade
                      </button>
                    </h3>
                    {panels.map(([id, name, min]) => (
                      <label key={id}>
                        {name}
                        <input
                          type="range"
                          style={
                            {
                              "--range-fill":
                                ((opacity[id] - min) * 100) / (100 - min) + "%",
                            } as React.CSSProperties
                          }
                          min={min}
                          max={100}
                          step={1}
                          value={opacity[id]}
                          aria-label={"Opacidade · " + name}
                          aria-valuetext={opacity[id] + "%"}
                          onChange={(e) =>
                            updateOpacity({
                              ...opacity,
                              [id]: e.currentTarget.valueAsNumber,
                            })
                          }
                        />
                        <span>{opacity[id]}%</span>
                      </label>
                    ))}
                  </div>
                  <button
                    className="sft-option sft-reset-layout"
                    onClick={() => {
                      for (const id of ["metrics", "text", "menu"])
                        localStorage.removeItem("sft.hud." + id);
                      reset((n) => n + 1);
                    }}
                  >
                    Restaurar posições dos painéis
                  </button>
                  {option(
                    "large",
                    "Ampliar tradução",
                    "Aumenta o texto das oito traduções recentes.",
                    MessageSquareText,
                  )}
                </>
              )}
            </main>
            <footer>
              <kbd>{d.key}</kbd> Abrir ou fechar <span />
              <kbd>Esc</kbd> Voltar ao jogo
            </footer>
          </section>
        </Floating>
      )}
    </div>
  );
}
