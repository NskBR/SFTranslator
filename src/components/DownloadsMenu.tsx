import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  Trash2,
  RotateCcw,
  X,
  CircleSlash,
} from "lucide-react";
import { Download } from "./icons";
import type { DownloadTask } from "../types";

export function DownloadsMenu({
  tasks,
  onModels,
  onClearHistory,
  onCancel,
  onRetry,
}: {
  tasks: DownloadTask[];
  onModels: () => void;
  onClearHistory: () => void;
  onCancel: (task: DownloadTask) => void;
  onRetry: (task: DownloadTask) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const id = useId();
  const active = tasks.filter((t) => t.status === "baixando");
  useLayoutEffect(() => {
    const anchor = trigger.current,
      box = panel.current;
    if (!open || !anchor || !box) return;
    function position() {
      if (!anchor || !box) return;
      const rect = anchor.getBoundingClientRect();
      box.style.top = rect.bottom + 8 + "px";
      box.style.right =
        Math.max(
          10,
          Math.min(innerWidth - rect.right, innerWidth - box.offsetWidth - 10),
        ) + "px";
    }
    position();
    box.focus({ preventScroll: true });
    const outside = (event: Event) => {
      if (
        !anchor.contains(event.target as Node) &&
        !box.contains(event.target as Node)
      )
        setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        anchor.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", position);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        className="report-trigger library-bell download-trigger"
        aria-label="Downloads"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-tip={active.length ? active.length + " em andamento" : "Downloads"}
        onClick={() => setOpen(!open)}
      >
        <Download size={17} />
        {active.length > 0 && <b>{active.length}</b>}
      </button>
      {open &&
        createPortal(
          <section
            ref={panel}
            id={id}
            tabIndex={-1}
            className="library-alerts download-menu"
            aria-label="Downloads da sessão"
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <header>
              <strong>Downloads</strong>
              <button
                onClick={() => {
                  setOpen(false);
                  onModels();
                }}
              >
                Ver modelos
              </button>
            </header>
            {!tasks.length && <p>Nenhum download nesta sessão.</p>}
            {[...active, ...tasks.filter((t) => t.status !== "baixando")].map(
              (task) => {
                const running = task.status === "baixando";
                const Icon = running
                  ? LoaderCircle
                  : task.status === "erro"
                    ? CircleAlert
                    : task.status === "cancelado"
                      ? CircleSlash
                      : CheckCircle2;
                return (
                  <article key={task.id} data-state={task.status}>
                    <Icon size={17} />
                    <div>
                      <strong>{task.name}</strong>
                      <small>
                        {running && task.cancelling
                          ? "Cancelando…"
                          : task.detail}
                      </small>
                      {running && (
                        <div
                          className="progress-track"
                          role="progressbar"
                          aria-label={task.name}
                          aria-valuenow={task.progress}
                        >
                          <i style={{ width: task.progress + "%" }} />
                        </div>
                      )}
                    </div>
                    {running && task.progress < 100 && (
                      <button
                        type="button"
                        className="download-cancel"
                        disabled={task.cancelling}
                        aria-label={"Cancelar download de " + task.name}
                        data-tip="Cancelar download"
                        onClick={() => onCancel(task)}
                      >
                        <X size={16} />
                      </button>
                    )}
                    {(task.status === "erro" ||
                      task.status === "cancelado") && (
                      <button
                        type="button"
                        aria-label={"Tentar novamente " + task.name}
                        onClick={() => onRetry(task)}
                      >
                        <RotateCcw size={14} />
                        Tentar novamente
                      </button>
                    )}
                  </article>
                );
              },
            )}
            {tasks.length > active.length && (
              <footer>
                <button type="button" onClick={onClearHistory}>
                  <Trash2 size={14} /> Limpar histórico
                </button>
              </footer>
            )}
          </section>,
          document.body,
        )}
    </>
  );
}
