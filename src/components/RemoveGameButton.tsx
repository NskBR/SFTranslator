import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "./icons";

export function RemoveGameButton({
  name,
  onConfirm,
  compact = false,
}: {
  name: string;
  onConfirm: () => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  function close() {
    setOpen(false);
    anchor.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    const button = anchor.current,
      box = panel.current;
    if (!open || !button || !box) return;
    const position = () => {
      const r = button.getBoundingClientRect();
      const x = Math.max(
        10,
        Math.min(r.right - box.offsetWidth, innerWidth - box.offsetWidth - 10),
      );
      const above =
        r.bottom + box.offsetHeight + 18 > innerHeight &&
        r.top > innerHeight - r.bottom;
      const y = above ? r.top - box.offsetHeight - 9 : r.bottom + 9;
      box.dataset.side = above ? "above" : "below";
      box.style.left = x + "px";
      box.style.top =
        Math.max(8, Math.min(y, innerHeight - box.offsetHeight - 8)) + "px";
      box.style.setProperty(
        "--tip-x",
        Math.max(14, Math.min(box.offsetWidth - 14, r.left + r.width / 2 - x)) +
          "px",
      );
    };
    position();
    box.querySelector("button")?.focus({ preventScroll: true });
    const outside = (e: Event) => {
      if (!button.contains(e.target as Node) && !box.contains(e.target as Node))
        setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("keydown", escape, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("keydown", escape, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", position);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={anchor}
        className={compact ? "model-delete" : "danger-button"}
        aria-label={compact ? "Remover " + name : undefined}
        data-tip={compact ? "Remover jogo" : undefined}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-haspopup="dialog"
        onClick={() => setOpen(!open)}
      >
        {compact ? <Trash2 size={15} /> : "Remover da biblioteca"}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            className="remove-confirm"
            id={id}
            role="dialog"
            aria-labelledby={id + "-title"}
            aria-describedby={id + "-note"}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <strong id={id + "-title"}>Remover “{name}” da biblioteca?</strong>
            <p id={id + "-note"}>O jogo e os modelos serão preservados.</p>
            <footer>
              <button type="button" className="secondary" onClick={close}>
                Cancelar
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  close();
                  onConfirm();
                }}
              >
                Remover
              </button>
            </footer>
          </div>,
          document.body,
        )}
    </>
  );
}
