import { afterEach, expect, it, vi } from "vitest";
import { renderTheme, themeKey } from "./themeTransition";
import { defaultVisual } from "./visualSettings";
import { initialSettings } from "./presets";
import { applyTheme } from "./applyTheme";
vi.mock("./applyTheme", () => ({ applyTheme: vi.fn(async () => {}) }));

afterEach(() => {
  Reflect.deleteProperty(document, "startViewTransition");
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("avoids motion on startup, when disabled, and for reduced motion", async () => {
  const start = vi.fn();
  Object.defineProperty(document, "startViewTransition", {
    value: start,
    configurable: true,
  });
  await renderTheme(initialSettings, false);
  await renderTheme(
    {
      ...initialSettings,
      appearance: { ...initialSettings.appearance, animations: false },
    },
    true,
  );
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  await renderTheme(initialSettings, true);
  expect(start).not.toHaveBeenCalled();
  expect(applyTheme).toHaveBeenCalledTimes(3);
});

it("only commits the latest requested theme if transitions overlap", async () => {
  const run: Array<() => Promise<void>> = [];
  const skipTransition = vi.fn();
  Object.defineProperty(document, "startViewTransition", {
    configurable: true,
    value: (apply: () => Promise<void>) => {
      let finish!: () => void;
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      run.push(async () => {
        await apply();
        finish();
      });
      return { skipTransition, ready: Promise.resolve(), finished };
    },
  });
  const a = renderTheme(initialSettings, true);
  const next = { ...initialSettings, theme: "violet" as const };
  const b = renderTheme(next, true);
  expect(document.documentElement.dataset.themeWipe).toBe("on");
  await run[1]();
  await run[0]();
  await Promise.all([a, b]);
  expect(skipTransition).toHaveBeenCalledOnce();
  expect(applyTheme).toHaveBeenCalledExactlyOnceWith(next, true);
  expect(document.documentElement.dataset.themeWipe).toBeUndefined();
});

it("ignores unrelated settings and detects changes to local theme variants", () => {
  expect(
    themeKey({
      ...initialSettings,
      enableTrayMode: !initialSettings.enableTrayMode,
    }),
  ).toBe(themeKey(initialSettings));
  expect(
    themeKey({
      ...initialSettings,
      appearance: { ...initialSettings.appearance, localThemeId:"example",localThemeVariant: 4 },
    }),
  ).not.toBe(themeKey({...initialSettings,appearance:{...initialSettings.appearance,localThemeId:"example"}}));
});

it("only wipes for a different active theme, not edits to visual settings",()=>{
 const key=themeKey(initialSettings);
 const changed={...initialSettings,appearance:{...initialSettings.appearance,localThemeVariant:3,imageId:"image",gradient:"ocean" as const,
 visual:{...defaultVisual,background:{...defaultVisual.background,enabled:true},accent:{mode:"solid" as const, colors:["#abcdef"]}}}};
 expect(themeKey(changed)).toBe(key);
 expect(themeKey({...changed,theme:"forest"})).not.toBe(key);
 expect(themeKey({...changed,appearance:{...changed.appearance,officialThemeId:"hinata"}})).not.toBe(key);
 expect(themeKey({...changed,appearance:{...changed.appearance,visual:{...defaultVisual,skin:"classic98"}}})).not.toBe(key);
});
