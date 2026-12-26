import type { AppSettings, ThemePreferences } from "../types";
import { defaultAppearance } from "./presets";
export function baseThemeSettings(
  settings: AppSettings,
  theme: AppSettings["theme"],
): AppSettings {
  const appearance = { ...defaultAppearance, ...settings.appearance };
  return {
    ...settings,
    theme,
    appearance: {
      ...appearance,
      visual: {
        ...appearance.visual,
        skin: "modern",
        background: { ...appearance.visual?.background, enabled: false },
      } as ThemePreferences["visual"],
      accent: appearance.accent,
      background: null,
      panel: null,
      surface: null,
      imageId: null,
      localThemeId: null,
      officialThemeId: null,
      gradient: "none",
      customCss: "",
    },
  };
}
