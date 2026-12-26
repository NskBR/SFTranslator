import type { AppSettings } from "../types";
import { applyTheme } from "./applyTheme";

export function themeKey({ theme, appearance: a }: AppSettings) {
  // Compare the selected theme, not editing controls or newly populated defaults.
  if (a.visual?.skin === "classic98") return "classic98";
  if (a.localThemeId) return JSON.stringify(["local", a.localThemeId, a.localThemeVariant ?? 0]);
  if (a.officialThemeId) return "official:" + a.officialThemeId;
  return "preset:" + theme;
}

function clearWipe(root: HTMLElement) {
  root.removeAttribute("data-theme-wipe");
  root.style.removeProperty("--wipe-radius");
  root.style.removeProperty("--wipe-clip");
}

let revision = 0;
let active: ViewTransition | undefined;

export async function renderTheme(settings: AppSettings, animate: boolean) {
  const request = ++revision;
  active?.skipTransition();
  active = undefined;
  const root = document.documentElement;
  const apply = async () => {
    if (request !== revision) return;
    await applyTheme(settings, true);
  };
  if (
    !animate ||
    !document.startViewTransition ||
    !settings.appearance.animations ||
    settings.appearance.visual?.motion === false ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    clearWipe(root);
    return apply();
  }
  // Chromium may target the root snapshot instead of the visible preset.
  // Only preset tiles can be reselected through the temporary snapshot.
  const reselect = (event: MouseEvent) => {
    if (
      request !== revision ||
      event.target !== root ||
      !event.detail ||
      document.querySelector("dialog[open], .modal-backdrop")
    )
      return;
    const tiles = document.querySelectorAll<HTMLButtonElement>(
      ".family-app-themes button.theme-tile:enabled",
    );
    const tile = Array.from(tiles).find((button) => {
      const rect = button.getBoundingClientRect();
      const pane = button.closest(".settings-content")?.getBoundingClientRect();
      return (
        pane &&
        event.clientY >= pane.top &&
        event.clientY <= pane.bottom &&
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    });
    if (tile) {
      tile.focus({ preventScroll: true });
      tile.click();
    }
  };
  document.addEventListener("click", reselect, true);
  root.dataset.themeWipe = "on";
  try {
    const transition = document.startViewTransition(async () => {
      await apply();
      if (request !== revision) return;
      const shell = document.querySelector(".shell");
      if (!shell) return;
      // The transition overlay lives outside the shell, including on transparent windows.
      const style = getComputedStyle(shell);
      root.style.setProperty("--wipe-radius", style.borderRadius);
      root.style.setProperty("--wipe-clip", style.clipPath);
    });
    active = transition;
    // Chromium can skip a transition when the window becomes hidden.
    void transition.ready.catch(() => {});
    await transition.finished;
  } catch {
    await apply();
  } finally {
    document.removeEventListener("click", reselect, true);
    if (request === revision) {
      active = undefined;
      clearWipe(root);
    }
  }
}
