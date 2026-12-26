import { invoke } from "@tauri-apps/api/core";

// Share concurrent reads without keeping the encoded image in the JS heap.
const pending = new Map<string, Promise<Blob>>();
export function themeImage(id: string) {
  const current = pending.get(id);
  if (current) return current;
  const request = invoke<string>("read_theme_image", { id })
    .then(async (data) => {
      if (!/^data:image\/(png|gif);base64,/.test(data))
        throw new Error("Imagem de tema inválida.");
      return (await fetch(data)).blob();
    })
    .finally(() => pending.delete(id));
  pending.set(id, request);
  return request;
}
