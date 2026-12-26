import {ColorField} from "../components/ui/ColorField";
import {RangeField} from "../components/ui/RangeField";
import { useState } from "react";
import { Palette, ChevronLeft, ChevronRight } from "lucide-react";
import { defaultMark, marks, markIds } from "./logoDesigns";
import { logoArt, normalizeLogo, type LogoSettings } from "./logo";
import type { VisualSettings } from "./visualSettings";

const swatches = [
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f59e0b",
  "#10b981",
  "#ffffff",
  "#182135",
  "#fb923c",
];

export function LogoPicker({
  value,
  onChange,
}: {
  value: VisualSettings;
  onChange: (logo: LogoSettings) => void;
}) {
  const logo = value.logo;
  const [active, select] = useState<number | null>(null);
  const key = logo.id === "auto" ? defaultMark : logo.id;
  const paint = logo.id === "auto" ? {} : (logo.paints[key] ?? {});
  const layers = [...marks[key].parts, ["Contorno", "#ffffff", ""]];
  const update = (patch: Partial<LogoSettings>) =>
    onChange(normalizeLogo({ ...logo, ...patch }));
  function change(patch: typeof paint) {
    update({
      id: key,
      paints: { ...logo.paints, [key]: { ...paint, ...patch } },
    });
  }
  function reset() {
    const next = { ...paint };
    if (active !== null) {
      delete next[active];
      delete next[active + "end"];
      if (active === layers.length - 1) {
        delete next.outline;
        delete next.width;
      }
    }
    update({ paints: { ...logo.paints, [key]: active === null ? {} : next } });
  }
  const outline = active === layers.length - 1;
  const width = Number(paint.width ?? 0);
  const color = (i: number) =>
    String(paint[i === layers.length - 1 ? "outline" : i] ?? layers[i][1]);
  const art = logoArt(
    logo.id === "auto" ? { ...value, logo: { ...logo, paints: {} } } : value,
    key,
  );
  return (
    <section className="logo-editor">
      <div className="logo-choices">
        {markIds.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={logo.id === id}
            onClick={() => {
              select(null);
              update({ id });
            }}
          >
            <img width="36" height="36" alt="" src={logoArt(value, id).url} />
            {marks[id].name}
          </button>
        ))}
      </div>
      <div className="logo-other">
        <button
          type="button"
          aria-pressed={logo.id === "auto"}
          onClick={() => {
            select(null);
            update({ id: "auto", adaptive: false });
          }}
        >
          Automático
        </button>
        <small>Interface, janela e bandeja</small>
      </div>
      {logo.id === "auto" && value.skin === "classic98" ? (
        <p>
          O modo automático usa a logo clássica. Escolha um desenho para editar.
        </p>
      ) : (
        <>
          <div className="layout-toggle-row">
            <i className="motion-symbol"><Palette size={18}/></i>
            <span>
              <strong>Adaptar ao tema</strong>
              <small>
                {logo.adaptive
                  ? "Suas cores manuais estão guardadas."
                  : "Selecione uma parte do desenho para editar."}
              </small>
            </span>
            <button
              type="button"
              aria-label="Adaptar ao tema"
              role="switch"
              aria-checked={logo.adaptive}
              className={"switch " + (logo.adaptive ? "on" : "")}
              onClick={() => update({ adaptive: !logo.adaptive })}
            >
              <i />
            </button>
          </div>
          {logo.adaptive ? (
            <>
              <div className="logo-source">
                {(["theme", "accent"] as const).map((source) => (
                  <button
                    key={source}
                    type="button"
                    aria-pressed={logo.source === source}
                    onClick={() => update({ source })}
                  >
                    {source === "theme" ? "Paleta do tema" : "Cor de destaque"}
                  </button>
                ))}
              </div>
              <div className="logo-art">
                <img src={art.url} width="132" alt="Prévia da logo" />
              </div>
            </>
          ) : (
            <>
              <div className="logo-stage">
                <div className="logo-art">
                  <img src={art.url} alt="Prévia da logo" />
                  <svg aria-hidden="true" viewBox="0 0 100 100">
                    {marks[key].parts.map(([, , d], i) => (
                      <path
                        key={i}
                        d={d}
                        data-layer={i}
                        fill="transparent"
                        onClick={() => select(i)}
                      />
                    ))}
                  </svg>
                </div>
                {active === null ? (
                  <div className="logo-layers">
                    {layers.map(([name], i) => (
                      <button
                        type="button"
                        key={name}
                        onClick={() => select(i)}
                      >
                        <i style={{ background: color(i) }} />
                        {name}
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="logo-paint">
                    <button
                      type="button"
                      className="logo-back"
                      onClick={() => select(null)}
                      aria-label="Voltar às partes"
                    >
                      <ChevronLeft size={16} />
                      {layers[active][0]}
                    </button>
                    <div className="logo-swatches">
                      {swatches.map((hex) => (
                        <button
                          type="button"
                          key={hex}
                          aria-label={hex}
                          aria-pressed={color(active) === hex}
                          style={{ background: hex }}
                          onClick={() =>
                            change(
                              outline
                                ? { outline: hex, width: width || 1 }
                                : {
                                    [active]: hex,
                                    ...(layers[active][3]
                                      ? { [active + "end"]: hex }
                                      : {}),
                                  },
                            )
                          }
                        />
                      ))}
                    </div>
                    {(layers[active][3]
                      ? [String(active), active + "end"]
                      : [outline ? "outline" : String(active)]
                    ).map((id, i) => {
                      const hex = String(
                        paint[id] ?? layers[active][i ? 3 : 1],
                      );
                      return (
                        <label key={id} className="logo-custom">
                          <i style={{ background: hex }} />
                          {i
                            ? "Final"
                            : layers[active][3]
                              ? "Início"
                              : "Cor"}{" "}
                          {hex.toUpperCase()}
                          <ColorField
                            aria-label={i ? "Cor final" : "Cor personalizada"}
                            value={hex}
                            onColor={(hex) =>
                              change({
                                [id]: hex,
                                ...(outline ? { width: width || 1 } : {}),
                              })
                            }
                          />
                        </label>
                      );
                    })}
                    {outline && (
                      <label className="logo-width">
                        Espessura<output>{width} px</output>
                        <RangeField
                          aria-label="Espessura do contorno"
                          min="0"
                          max="4"
                          step=".5"
                          value={width}
                          onChange={(e) =>
                            change({ width: e.target.valueAsNumber })
                          }
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="logo-reset"
                onClick={reset}
                disabled={!Object.keys(paint).length}
              >
                {active === null
                  ? "Restaurar cores da logo"
                  : "Restaurar camada"}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
