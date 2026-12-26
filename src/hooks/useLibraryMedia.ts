import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

export function useWordCounts() {
  const [counts, set] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let done = false,
      timer: number | undefined;
    async function load() {
      try {
        const data = await invoke<{ wordsByGame?: Record<string, number> }>(
          "translation_metrics",
        );
        if (!done) set(data.wordsByGame ?? {});
      } catch {
        /* Leave the optional statistic hidden. */
      }
    }
    void load();
    const off = listen("metrics-updated", () => {
      if (!done && !timer)
        timer = window.setTimeout(() => {
          timer = undefined;
          void load();
        }, 1000);
    });
    return () => {
      done = true;
      clearTimeout(timer);
      void off.then((stop) => stop());
    };
  }, []);
  return counts;
}

let database: Promise<IDBDatabase> | undefined;
function openDb() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("sft-library-media", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("covers");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}
export async function saveCover(id: string, file?: File) {
  let cover: Blob | undefined;
  if (file) {
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 12 * 1024 * 1024
    )
      throw Error("Use PNG, JPEG ou WebP de até 12 MB.");
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1280 / image.width, 1280 / image.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      cover = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(Error("Imagem inválida."))),
          "image/webp",
          0.9,
        ),
      );
    } finally {
      image.close();
    }
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("covers", "readwrite");
    const store = tx.objectStore("covers");
    if (cover) store.put(cover, id);
    else store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  window.dispatchEvent(new CustomEvent("sft-cover", { detail: id }));
}

// Only mounted cards and the current recent games hold decoded images.
export function useCover(id: string) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!("indexedDB" in window)) return;
    let revision = 0,
      objectUrl: string | undefined;
    async function read() {
      const token = ++revision;
      const db = await openDb();
      if (token !== revision) return;
      const req = db.transaction("covers").objectStore("covers").get(id);
      req.onsuccess = () => {
        if (token !== revision) return;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = req.result ? URL.createObjectURL(req.result) : undefined;
        setUrl(objectUrl);
      };
    }
    const refresh = (e?: Event) => {
      if (!e || (e as CustomEvent).detail === id) void read().catch(() => {});
    };
    refresh();
    window.addEventListener("sft-cover", refresh);
    return () => {
      revision++;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      window.removeEventListener("sft-cover", refresh);
    };
  }, [id]);
  return url;
}
