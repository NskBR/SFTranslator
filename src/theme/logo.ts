import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";

import classicIcon from "../assets/sftranslator-classic98.png";
import { defaultMark, marks, markIds, type LogoId } from "./logoDesigns";
import type { VisualSettings } from "./visualSettings";
import type { RgbConfig } from "../domain/rgbTheme";

export type Paint = Record<string, string | number>;
export interface LogoSettings {
  id: LogoId | "auto";
  adaptive: boolean;
  source: "theme" | "accent";
  paints: Partial<Record<LogoId, Paint>>;
}
const hex = (v: unknown): v is string =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
export function normalizeLogo(
  input?: Partial<LogoSettings> | null,
): LogoSettings {
  const paints: LogoSettings["paints"] = {};
  for (const key of markIds) {
    const raw = input?.paints?.[key];
    if (!raw) continue;
    const paint: Paint = {};
    for (const id of [
      ...marks[key].parts.flatMap((_, i) => [String(i), i + "end"]),
      "outline",
    ]) {
      if (hex(raw[id])) paint[id] = raw[id];
    }
    if (typeof raw.width === "number" && Number.isFinite(raw.width))
      paint.width = Math.min(4, Math.max(0, raw.width));
    if (Object.keys(paint).length) paints[key] = paint;
  }
  return {
    id: markIds.includes(input?.id as LogoId) ? input!.id! : "auto",
    source: input?.source === "theme" ? "theme" : "accent",
    adaptive: input?.adaptive === true,
    paints,
  };
}

export function logoArt(v: VisualSettings, id: LogoId, still = false) {
  const { adaptive, paints, source } = v.logo;
  const paint = paints[id] ?? {};
  const theme = source === "theme";
  const rgb: RgbConfig | undefined =
    adaptive &&
    (theme ? v.background.enabled && v.background.rgb : v.accent.mode === "rgb")
      ? theme
        ? v.rgb
        : v.accentRgb
      : undefined;
  const css = adaptive ? getComputedStyle(document.documentElement) : null;
  const palette =
    !css ? [] : rgb?.colors ??
    (theme && v.background.enabled
      ? v.background.colors
      : !theme && v.accent.mode !== "base"
        ? v.accent.mode === "solid"
          ? v.accent.colors.slice(0, 1)
          : v.accent.colors
        : ["--logo-primary", "--logo-secondary"]
            .map((k) => css.getPropertyValue(k).trim())
            .filter(hex));
  const base = palette[0] ?? "#06b6d4";
  const ink =
    parseInt(base.slice(1, 3), 16) * 0.299 +
      parseInt(base.slice(3, 5), 16) * 0.587 +
      parseInt(base.slice(5), 16) * 0.114 >
    155
      ? "#172039"
      : "#ffffff";
  const width = Number(paint.width ?? 0);
  const tint =
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          parseInt(base.slice(i, i + 2), 16) * 0.7 +
            parseInt(ink.slice(i, i + 2), 16) * 0.3,
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  const secondary = palette[1] && palette[1] !== base ? palette[1] : tint;
  // Foreground glyphs need contrast against the pages, bubbles and globe.
  const inkLayers: Record<LogoId, number[]> = {
    sfDialogue: [],
    sfLanguage: [2],
    sfFlow: [],
    sf: [3],
    chat: [1, 3],
    book: [3, 4],
    world: [1, 3],
    swap: [],
  };
  const parts = marks[id].parts.map(([name, start, path, end], i) => {
    const foreground = inkLayers[id].includes(i);
    const alternate = id === "book" ? i === 2 : i >= 2;
    const fill = adaptive
      ? foreground
        ? ink
        : alternate
          ? secondary
          : base
      : String(paint[i] ?? start);
    const finish = adaptive
      ? end && !foreground
        ? alternate
          ? base
          : secondary
        : undefined
      : (paint[i + "end"] ?? end);
    const stops =
      rgb && finish
        ? [...rgb.colors, rgb.colors[0]]
        : finish
          ? [fill, finish]
          : [fill];
    const moving =
      rgb &&
      finish &&
      v.motion &&
      !still &&
      document.documentElement.dataset.animations !== "off" &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const rotate = rgb ? rgb.angle - 90 : 90;
    const gradient =
      '<linearGradient id="mark' +
      i +
      '" spreadMethod="repeat" gradientTransform="rotate(' +
      rotate +
      ' .5 .5)">' +
      stops
        .map(
          (c, j) =>
            '<stop offset="' +
            j / Math.max(1, stops.length - 1) +
            '" stop-color="' +
            c +
            '"/>',
        )
        .join("") +
      (moving
        ? '<animateTransform attributeName="gradientTransform" type="translate" additive="sum" from="0 0" to="' +
          (rgb.reverse ? -1 : 1) +
          ' 0" dur="' +
          rgb.duration +
          's" repeatCount="indefinite"/>'
        : "") +
      "</linearGradient>";
    return {
      name,
      gradient,
      stops,
      moving,
      path:
        '<path fill-rule="' +
        (name.startsWith("Letra") ||
        (id === "sf" && i === 3) ||
        (id === "sfLanguage" && i === 2)
          ? "evenodd"
          : "nonzero") +
        '" data-layer="' +
        i +
        '" d="' +
        path +
        '" fill="url(#mark' +
        i +
        ')" stroke="' +
        (paint.outline ?? "#ffffff") +
        '" stroke-width="' +
        width +
        '" stroke-linejoin="round" paint-order="stroke"/>',
    };
  });
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="128" height="128"><defs>' +
    parts.map((p) => p.gradient).join("") +
    "</defs>" +
    parts.map((p) => p.path).join("") +
    "</svg>";
  return {
    svg,
    wordmark: parts.slice(0, 2).map((part, index) => {
      if (part.moving) {
        const fill =
          '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="20"><defs>' +
          part.gradient +
          '</defs><rect width="16" height="20" fill="url(#mark' +
          index +
          ')"/></svg>';
        return (
          'url("data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(fill) +
          '")'
        );
      }
      const stops = id.startsWith("sf") ? part.stops : parts[0].stops;
      const colors = stops.length === 1 ? [stops[0], stops[0]] : stops;
      return "linear-gradient(135deg," + colors.join(",") + ")";
    }),
    url: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg),
  };
}
let url = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href;
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export const useBrandLogo = () => useSyncExternalStore(subscribe, () => url);
let nativeUrl = "",
  timer: number | undefined;
async function updateNative(src: string) {
  let pixels: number[] | undefined;
  if (src !== classicIcon) {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0, 32, 32);
    pixels = Array.from(ctx.getImageData(0, 0, 32, 32).data);
  }
  if (nativeUrl === src)
    await invoke("set_visual_brand", {
      classic: src === classicIcon,
      pixels: pixels ?? null,
    });
}
let savedIcon = "";
let iconQueue = Promise.resolve();
function syncSavedIcon(url: string) {
  if (savedIcon === url || import.meta.env.DEV) return;
  savedIcon = url;
  iconQueue = iconQueue.then(async () => {
    if (savedIcon !== url) return;
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
    const frames = new Uint8Array(sizes.reduce((total, n) => total + n * n * 4, 0));
    let offset = 0;
    for (const n of sizes) {
      canvas.width = canvas.height = n;
      ctx.drawImage(image, 0, 0, n, n);
      frames.set(ctx.getImageData(0, 0, n, n).data, offset);
      offset += n * n * 4;
    }
    if (savedIcon === url) await invoke("sync_saved_brand", frames);
  }).catch(error => {
    if (savedIcon === url) savedIcon = "";
    console.warn("Falha ao sincronizar atalhos do Windows", error);
  });
}

export function syncLogo(v: VisualSettings, preview = false, persistIcon = false) {
  const { id } = v.logo;
  const key = id === "auto" ? defaultMark : id;
  const fixed = id === "auto" && v.skin === "classic98" ? classicIcon : null;
  const visual = id === "auto" ? { ...v, logo: { ...v.logo, paints: {} } } : v;
  const art = fixed ? null : logoArt(visual, key);
  const next = fixed ?? art!.url;
  const style = document.documentElement.style;
  for (const [i, name] of ["--brand-s", "--brand-f"].entries()) {
    if (art) style.setProperty(name, art.wordmark[i]);
    else style.removeProperty(name);
  }
  if (next !== url) {
    url = next;
    listeners.forEach((cb) => cb());
  }
  // Updating the shell icon requires SVG decoding, a canvas and native IPC.
  // Keep those out of the drag path, even when the color picker pauses.
  if (preview) return;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon && icon.href !== next) icon.href = next;
  if (!("__TAURI_INTERNALS__" in window)) return;
  const src = fixed ?? logoArt(visual, key, true).url;
  // A saved logo can match the last preview without having reached the shortcuts.
  if (persistIcon) syncSavedIcon(src);
  if (nativeUrl === src) return;
  nativeUrl = src;
  clearTimeout(timer);
  timer = window.setTimeout(
    () =>
      void updateNative(src).catch((err) => {
        if (nativeUrl === src) nativeUrl = "";
        console.warn("Falha ao atualizar o ícone", err);
      }),
    140,
  );
}
