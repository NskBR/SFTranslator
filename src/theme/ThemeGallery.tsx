import { useState } from "react";
import { Check, Palette, RotateCcw, Settings2 } from "lucide-react";
import { themePresets } from "./presets";
import { normalizeRgbConfig, rgbFrame } from "../domain/rgbTheme";
import { ThemePreview } from "./ThemePreview";
import type { AppSettings } from "../types";

const filters = ["Destaques", "Escuros", "Claros", "Todos"] as const;
type Props = {
  settings: AppSettings;
  select: (id: AppSettings["theme"]) => void;
  reset: () => void;
  customize: () => void;
  classic: () => void;
  rgb: () => void;
};

export function ThemeGallery({
  settings,
  select,
  reset,
  customize,
  classic,
  rgb,
}: Props) {
  const [filter, setFilter] = useState<(typeof filters)[number]>("Destaques");
  const a = settings.appearance;
  const spectrum = rgbFrame(normalizeRgbConfig(a.visual?.rgb), 0);
  const retro = a.visual?.skin === "classic98";
  const selected =
    retro ||
    a.visual?.background?.enabled ||
    a.localThemeId ||
    a.officialThemeId ||
    a.imageId ||
    a.gradient !== "none"
      ? null
      : settings.theme;
  const featured = ["amber", "rgb-spectrum", "light-pearl", "rose-coal"];
  if (selected && !featured.includes(selected)) featured[3] = selected;
  const visible = themePresets.filter(
    (t) =>
      filter === "Todos" ||
      (filter === "Destaques"
        ? featured.includes(t.id)
        : t.light === (filter === "Claros")),
  );
  return (
    <section className="settings-panel family-app-themes preset-library">
      <header>
        <h2>
          <Palette size={17} />
          Tema do aplicativo
        </h2>
        <button className="preset-reset" type="button" onClick={reset}>
          <RotateCcw size={14} />
          Restaurar personalização
        </button>
        <div className="preset-filters" role="group" aria-label="Filtrar temas">
          {filters.map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={name === filter}
              onClick={() => setFilter(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </header>
      <div className="preset-cards">
        {visible.map((t) => (
          <div key={t.id} data-light={t.light}>
            <button
              type="button"
              className="theme-tile"
              aria-pressed={selected === t.id}
              onClick={() => select(t.id)}
            >
              {selected === t.id && (
                <span className="base-theme-check">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
              <ThemePreview
                background={
                  t.id === "rgb-spectrum"
                    ? spectrum.background
                    : t.gradient || t.background
                }
                accent={
                  t.id === "rgb-spectrum" ? spectrum.gradient : t.accentFill
                }
              />
              <b>{t.name}</b>
            </button>
            {(t.id === "amber" || t.id === "rgb-spectrum") && (
              <button
                className="preset-gear"
                type="button"
                aria-label={
                  t.id === "amber" ? "Personalizar fundo" : "Configurar RGB"
                }
                data-tip={
                  t.id === "amber" ? "Personalizar fundo" : "Configurar RGB"
                }
                onClick={t.id === "amber" ? customize : rgb}
              >
                <Settings2 size={15} />
              </button>
            )}
          </div>
        ))}
        {filter !== "Escuros" && (
          <div>
            <button
              type="button"
              className="theme-tile"
              aria-pressed={retro}
              onClick={classic}
            >
              {retro && (
                <span className="base-theme-check">
                  <Check size={12} />
                </span>
              )}
              <span className="visual-classic-sample">
                <i>SFTranslator</i>
                <b>Seu tradutor</b>
                <em />
              </span>
              <b>Clássico 98</b>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
