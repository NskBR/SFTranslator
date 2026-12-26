import { afterEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { applyTheme } from "./applyTheme";
import { applyVisual } from "./applyVisual";
import { defaultVisual } from "./visualSettings";
import { initialSettings } from "./presets";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({ setZoom: async () => {} }),
}));
vi.mock("./logo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./logo")>()),
  syncLogo: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  Reflect.deleteProperty(document, "fonts");
});
function setup() {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
}
it("shares concurrent wallpaper reads and releases the object URL when reverting", async () => {
  setup();
  const revoke = vi.fn();
  vi.stubGlobal("URL", {
    createObjectURL: () => "blob:wallpaper",
    revokeObjectURL: revoke,
  });
  vi.stubGlobal("fetch", async () => ({ blob: async () => new Blob() }));
  vi.mocked(invoke).mockResolvedValue("data:image/gif;base64,R0lGODlh");
  const theme = {
    ...initialSettings,
    appearance: { ...initialSettings.appearance, imageId: "a".repeat(64) },
  };
  await Promise.all([applyTheme(theme), applyTheme(theme)]);
  await applyTheme(theme);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(document.documentElement.dataset.wallpaper).toBe("on");
  expect(revoke).not.toHaveBeenCalled();
  await applyTheme(initialSettings);
  expect(revoke).toHaveBeenCalledWith("blob:wallpaper");
  expect(document.documentElement.dataset.wallpaper).toBe("off");
});
it("keeps only the selected custom font registered", async () => {
  setup();
  const fonts = new Set();
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: fonts,
  });
  vi.stubGlobal(
    "FontFace",
    class {
      constructor(public family: string) {}
      async load() {
        return this;
      }
    },
  );
  vi.mocked(invoke).mockResolvedValue("data:font/ttf;base64,AA==");
  for (const id of ["a", "a", "b"]) {
    await applyVisual({ ...defaultVisual, font: "custom:" + id.repeat(64) });
    expect(fonts.size).toBe(1);
  }
  expect(invoke).toHaveBeenCalledTimes(2);
  await applyVisual(defaultVisual);
  expect(fonts.size).toBe(0);
});

it("only requests shortcut updates for committed themes, even after an identical preview", async () => {
  setup();
  const { syncLogo } = await import("./logo");
  await applyTheme(initialSettings);
  expect(syncLogo).toHaveBeenLastCalledWith(expect.anything(), false, false);
  await applyTheme(initialSettings, true);
  expect(syncLogo).toHaveBeenLastCalledWith(expect.anything(), false, true);
});
