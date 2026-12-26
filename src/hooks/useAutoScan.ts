import { useState, useEffect, useRef } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import type { Game } from "../types";

export interface Progress {
  folders: number;
  files: number;
  checked: number;
  found: number;
  checking: boolean;
}
export interface Preview {
  games: Game[];
  duplicates: number;
  unchanged?: number;
  inaccessible: number;
}

export function startScan(
  folder: string,
  onProgress?: (p: Progress) => void,
  onlyNew = false,
) {
  const scanId = crypto.randomUUID();
  const progress = new Channel<Progress>();
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    void invoke("cancel_games_scan", { scanId }).catch(() => {});
  };
  progress.onmessage = (p) => {
    if (cancelled) cancel();
    else onProgress?.(p);
  };
  const result = invoke<Preview>("scan_games_folder", {
    folder,
    scanId,
    onlyNew,
    progress,
  });
  return { cancel, result };
}

const fallback = 15 * 60 * 1000;
export function useAutoScan(
  folder: string | undefined,
  paused: boolean,
  games: Game[],
  request = 0,
  seconds = 900,
  warn?: (message: string) => void,
) {
  const [last, setLast] = useState<{
    folder: string;
    preview?: Preview;
    error?: string;
  }>();
  const next = useRef(0);
  useEffect(() => {
    setLast(undefined);
  }, [folder]);
  useEffect(() => {
    next.current = 0;
  }, [folder, seconds, request]);
  useEffect(() => {
    if (!folder || paused) return;
    const path = folder;
    const realtime = seconds === 0;
    const delay = Math.max(5, seconds) * 1000;
    let active = true;
    let current: ReturnType<typeof startScan> | undefined;
    let timer: number;
    let watcher: string | undefined;
    let dirty = false;
    let failed = false;
    function schedule(ms: number) {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, ms);
    }
    function disconnect() {
      if (watcher)
        void invoke("unwatch_games_folder", { id: watcher }).catch(() => {});
      watcher = undefined;
    }
    function unavailable() {
      if (!active || failed) return;
      failed = true;
      disconnect();
      warn?.("Monitoramento indisponível. Nova tentativa em 15 minutos.");
      if (!current) schedule(fallback);
    }
    async function connect() {
      failed = false;
      const changes = new Channel<boolean>();
      changes.onmessage = (ok) => {
        if (!active || failed) return;
        if (!ok) {
          unavailable();
          return;
        }
        dirty = true;
        if (!current) schedule(2000);
      };
      try {
        watcher = await invoke<string>("watch_games_folder", {
          folder: path,
          changes,
        });
        if (!active || failed) disconnect();
      } catch {
        unavailable();
      }
    }
    async function run() {
      if (!active || current) return;
      dirty = false;
      if (realtime && !watcher) {
        await connect();
        if (!active) return;
      }
      try {
        current = startScan(path);
        const preview = await current.result;
        if (active) setLast({ folder: path, preview });
      } catch (e) {
        if (active) {
          setLast({ folder: path, error: String(e) });
          if (realtime) unavailable();
        }
      } finally {
        current = undefined;
        if (active) {
          next.current = Date.now() + delay;
          if (!realtime) schedule(delay);
          else if (failed) schedule(fallback);
          else if (dirty) schedule(2000);
        }
      }
    }
    schedule(realtime ? 0 : Math.max(0, next.current - Date.now()));
    return () => {
      active = false;
      window.clearTimeout(timer);
      current?.cancel();
      disconnect();
    };
  }, [folder, paused, request, seconds, warn]);
  if (!folder || last?.folder !== folder) return;
  if (last.error) return { folder, error: last.error };
  if (!last.preview) return;
  const known = new Set(games.map((g) => g.executablePath.toLowerCase()));
  const fresh = last.preview.games.filter(
    (g) => !known.has(g.executablePath.toLowerCase()),
  );
  if (!fresh.length && !last.preview.inaccessible) return;
  return { folder, preview: { ...last.preview, games: fresh } };
}
