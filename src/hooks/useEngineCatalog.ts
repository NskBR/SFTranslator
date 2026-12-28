import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
export type Module = {
  changelog?: unknown;
  id: string;
  engine: string;
  version: string;
  bundled: string;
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
    const timer = window.setTimeout(() => setBusy("auto"), 6 * 60 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [enabled, busy]);
  return { modules, setModules, busy, setBusy, error, fail };
}
