import { useState } from "react";
import type { Game } from "../types";

const prefix = "sft-new-scan:";

export function useNewGames() {
  const [newIds, setNewIds] = useState(() => {
    try {
      return new Set(
        Object.keys(localStorage)
          .filter((key) => key.startsWith(prefix))
          .map((key) => key.slice(prefix.length)),
      );
    } catch {
      return new Set<string>();
    }
  });

  function markImported(games: Game[]) {
    if (!games.length) return;
    const ids = games.map((game) => game.id);
    setNewIds((previous) => new Set([...previous, ...ids]));
    try {
      for (const id of ids) localStorage.setItem(prefix + id, "1");
    } catch {
      /* Keep the markers for this session if storage is unavailable. */
    }
  }

  function markSeen(id: string) {
    if (!newIds.has(id)) return;
    setNewIds((previous) => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    try {
      localStorage.removeItem(prefix + id);
    } catch {
      /* Session only. */
    }
  }
  return { newIds, markImported, markSeen };
}
