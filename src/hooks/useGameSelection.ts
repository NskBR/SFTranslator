import { useEffect, useRef, useState } from "react";
import type { Game } from "../types";

type Modifiers = Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">;

export function useGameSelection(visible: Game[], remove?: (games: Game[]) => Promise<boolean>) {
  const [ids, setIds] = useState(new Set<string>());
  const anchor = useRef<string>();
  const selected = visible.filter(game => ids.has(game.id));

  function selectAll() {
    setIds(new Set(visible.map(game => game.id)));
  }

  function clear() {
    setIds(new Set());
    anchor.current = undefined;
  }

  function select(id: string, event: Modifiers) {
    if (event.shiftKey && anchor.current) {
      const a = visible.findIndex(game => game.id === anchor.current);
      const b = visible.findIndex(game => game.id === id);
      if (a >= 0 && b >= 0) {
        const next = new Set(ids);
        for (let i = Math.min(a,b); i <= Math.max(a,b); i++) next.add(visible[i].id);
        setIds(next);
        return;
      }
    }
    anchor.current = id;
    if (event.ctrlKey || event.metaKey) {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      setIds(next);
    } else setIds(new Set([id]));
  }

  async function removeSelected() {
    if (selected.length && await remove?.(selected)) clear();
  }

  useEffect(() => {
    // A filter change must never include hidden games in a destructive action.
    if (selected.length !== ids.size) setIds(new Set(selected.map(game => game.id)));
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.isComposing ||
          document.querySelector('dialog[open], [aria-modal="true"], [role="dialog"], [role="alertdialog"], .choice-popup, .remove-confirm') ||
          (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable=true],[role=textbox]'))) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a" && visible.length) {
        event.preventDefault();
        selectAll();
      } else if (event.key === "Escape" && selected.length) clear();
      else if (event.key === "Delete" && !event.repeat && selected.length && remove) {
        event.preventDefault();
        void removeSelected();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  return { ids, selected, select, selectAll, clear, removeSelected };
}
