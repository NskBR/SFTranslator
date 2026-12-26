import palettes from "./palettes.json";
import type { AppSettings, ThemePreferences } from "../types";

export const defaultAppearance: ThemePreferences = {
  accent: null,
  background: null,
  panel: null,
  surface: null,
  font: "system",
  gradient: "none",
  gradientAngle: 135,
  animations: true,
  animatedIcons: true,
  iconStyle: "default",
  imageId: null,
  localThemeId: null,
  officialThemeId: null,
  localThemeVariant: 0,
  customCss: "",
};

export const initialSettings: AppSettings = {
  enableExperimentalChainedFlow: false,
  enableTrayMode: false,
  theme: "amber",
  appearance: defaultAppearance,
};

// Shared with the Tauri preference validator. Keep the original six IDs for upgrades.
export const isThemeId = (key: unknown): key is AppSettings["theme"] =>
  typeof key === "string" &&
  Object.prototype.hasOwnProperty.call(palettes, key);

export const themePresets = (
  Object.keys(palettes) as AppSettings["theme"][]
).map((id) => {
  const { colors, name, light, accent, panels } = palettes[id];
  const background = colors[0];
  const gradient =
    colors.length > 1
      ? "linear-gradient(135deg," + colors.join(",") + ")"
      : undefined;
  const accentFill =
    accent.length > 1
      ? "linear-gradient(90deg," + accent.join(",") + ")"
      : accent[0];
  return {
    id,
    name,
    light,
    background,
    gradient,
    accent: accent[0],
    accentFill,
    accentStops: accent,
    panel: panels[0],
    surface: panels[1],
    raised: panels[2],
  };
});

export type LocalTheme = {
  id: string;
  name: string;
  author: string;
  variants: {
    name: string;
    image: string;
    preview: string;
    medium?: string;
    compact?: string;
    preset: string;
    appearance: {
      palette?: {
        surface: string;
        raised: string;
        accent: string;
        strong: string;
      };
      geometry?: {
        window?: string;
        cardRadius?: string;
        navigationRadius?: string;
      };
      font?: string;
    };
    darkness: number;
    panelOpacity: number;
    position: "center" | "left" | "right";
  }[];
};

export type ThemeImage = { id: string; name: string; mime: string };
