import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
export type Module = {
  changelog?: unknown;
  id: string;
  engine: string;
  version: string;
  bundled: string;
  separate?: boolean;
  installed: boolean;
  broken: boolean;
  size: number;
  available?: string;
  previous?: string;
  required?: string;
  update: boolean;
  bytes?: number;
};
export const request = (action: string, id?: string) =>
  invoke<Module[]>("engine_modules", { action, id });

export type EngineCatalog = ReturnType<typeof useEngineCatalog>;

export function useEngineCatalog(enabled = true) {
  const [modules, setModules] = useState<Module[]>([]);
  const [busy, setBusy] = useState(enabled ? "auto" : "");
  const [error, fail] = useState("");
  useEffect(() => {
    if (!enabled || busy !== "auto") return;
    let live = true;
    async function load() {
      try {
        const local = await request("list");
        if (!live) return;
        setModules(local);
        const latest = await request("auto");
        if (live) {
          setModules(latest);
          fail("");
        }
      } catch {
        if (live)
          fail(
            "Catálogo indisponível. As versões locais continuam disponíveis.",
          );
      } finally {
        if (live) setBusy("");
      }
    }
    void load();
    return () => {
      live = false;
    };
  }, [enabled, busy]);
  useEffect(() => {
    if (!enabled || busy) return;
    let active = true;
    let pending = false;
    const timer = window.setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await request("poll");
        if (active && result.length) setModules(result);
        if (active) fail((old) => old.startsWith("Catálogo indisponível") ? "" : old);
      } catch {
        // Keep the last verified catalog when offline.
      } finally {
        pending = false;
      }
    }, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled, busy]);
  return { modules, setModules, busy, setBusy, error, fail };
}
