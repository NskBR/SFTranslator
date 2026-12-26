import {ColorField} from "../components/ui/ColorField";
import { StudioDialog } from "./StudioDialog";
import { useEffect, useRef, useState } from "react";

import { ArrowLeftRight, Plus, Trash2 } from "lucide-react";
import {
  normalizeRgbConfig,
  rgbFrame,
  rgbCycle,
  type RgbConfig,
  type RgbProfile,
} from "../domain/rgbTheme";

function RgbPreview({ config, title }: { config: RgbConfig; title: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduced =
      document.documentElement.dataset.animations === "off" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const paint = (time: number) => {
      const colors = rgbFrame(config, reduced ? 0 : time);
      if (ref.current) {
        ref.current.style.background = colors.background;
        ref.current.style.setProperty("--preview-accent", colors.gradient);
      }
      if (!reduced) frame = requestAnimationFrame(paint);
    };
    paint(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [config]);
  return (
    <div
      ref={ref}
      className="rgb-live-preview"
      aria-label="Prévia das cores RGB"
    >
      <div className="rgb-preview-window">
        <div className="rgb-preview-heading">
          <i />
          <span>{title}</span>
          <b>•••</b>
        </div>
        <div className="rgb-preview-content">
          <i />
          <div>
            <span />
            <span />
          </div>
          <button type="button" tabIndex={-1} disabled>
            Jogar
          </button>
        </div>
        <div className="rgb-preview-progress" />
      </div>
    </div>
  );
}

export function RgbThemeDialog({
  panel,
  config,
  profiles,
  onApply,
  onClose,
  onPreview,
  onCancelPreview,
  title = "Tema RGB",
}: {
  panel: "rgb" | "accentRgb";
  title?: string;
  config: RgbConfig | undefined;
  profiles: RgbProfile[];
  onApply: (config: RgbConfig, profiles: RgbProfile[]) => void;
  onClose: () => void;
  onPreview?: (config: RgbConfig) => void;
  onCancelPreview?: () => void;
}) {
  const applied = useRef(false);
  const initial = useRef(
    JSON.stringify([normalizeRgbConfig(config), profiles]),
  );
  const previewCallback = useRef(onPreview),
    cancelCallback = useRef(onCancelPreview);
  previewCallback.current = onPreview;
  cancelCallback.current = onCancelPreview;
  const [draft, setDraft] = useState(() => normalizeRgbConfig(config));
  const [saved, setSaved] = useState(profiles);
  const [name, setName] = useState("");
  const [selectedColor, setSelectedColor] = useState(0);
  const [message, setMessage] = useState("");
  const draggingColor = useRef(false);
  useEffect(() => {
    const preview = () => previewCallback.current?.(normalizeRgbConfig(draft));
    if (!draggingColor.current) {
      preview();
      return;
    }
    draggingColor.current = false;
    const timer = window.setTimeout(preview, 150);
    return () => window.clearTimeout(timer);
  }, [draft]);
  useEffect(
    () => () => {
      if (!applied.current) cancelCallback.current?.();
    },
    [],
  );
  const update = (patch: Partial<RgbConfig>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const saveProfile = () => {
    const label = name.trim();
    if (!label) return;
    if (
      saved.length >= 12 &&
      !saved.some((profile) => profile.name === label)
    ) {
      setMessage("Limite de 12 perfis. Exclua um para salvar outro.");
      return;
    }
    setSaved((current) => [
      ...current.filter((profile) => profile.name !== label),
      { name: label, config: normalizeRgbConfig(draft) },
    ]);
    setMessage("Perfil preparado. Clique em Aplicar e salvar para confirmar.");
  };
  const track = (percent: number) => ({
    backgroundSize: percent + "% 6px,100% 6px",
    backgroundImage:
      "linear-gradient(90deg," +
      draft.colors.join(",") +
      "),linear-gradient(var(--line),var(--line))",
  });
  return (
    <StudioDialog
      panel={panel}
      title={title}
      dirty={JSON.stringify([draft, saved]) !== initial.current}
      onCancel={onClose}
      onApply={() => {
        applied.current = true;
        onApply(normalizeRgbConfig(draft), saved);
        onClose();
      }}
    >
      <RgbPreview config={draft} title={title} />
      <div className="studio-sliders">
        <label className="studio-slider">
          Direção <output>{draft.angle}°</output>
          <input
            className="rgb-direction-slider"
            type="range"
            min="0"
            max="360"
            step="15"
            value={draft.angle}
            style={track(draft.angle / 3.6)}
            onChange={(e) => update({ angle: Number(e.target.value) })}
          />
        </label>
        <label className="studio-slider">
          Velocidade do RGB <output>{draft.duration} s por ciclo</output>
          <input
            className="rgb-direction-slider"
            type="range"
            aria-label="Velocidade do RGB"
            aria-valuetext={
              draft.duration +
              (draft.duration === 1 ? " segundo" : " segundos") +
              " por ciclo"
            }
            min={0}
            max={rgbCycle.max - rgbCycle.min}
            step={1}
            value={rgbCycle.max - draft.duration}
            style={track(
              ((rgbCycle.max - draft.duration) * 100) /
                (rgbCycle.max - rgbCycle.min),
            )}
            onChange={(e) =>
              update({ duration: rgbCycle.max - e.currentTarget.valueAsNumber })
            }
          />
          <span className="rgb-speed-scale" aria-hidden="true">
            <span>Lento</span>
            <span>Rápido</span>
          </span>
        </label>
      </div>
      <div className="layout-toggle-row">
        <i className="motion-symbol">
          <ArrowLeftRight size={18} />
        </i>
        <span>
          <strong>Inverter sequência das cores</strong>
        </span>
        <button
          type="button"
          className={draft.reverse ? "switch on" : "switch"}
          role="switch"
          aria-label="Inverter sequência das cores"
          aria-checked={draft.reverse}
          onClick={() => update({ reverse: !draft.reverse })}
        >
          <i />
        </button>
      </div>
      <fieldset>
        <legend>
          Cores da sequência <small>2 a 8 cores</small>
        </legend>
        <div className="rgb-color-editor">
          <div
            className="rgb-color-strip"
            style={{
              background: `linear-gradient(90deg,${draft.colors.join(",")})`,
            }}
          >
            {draft.colors.map((color, index) => (
              <ColorField
                key={index}
                value={color}
                aria-label={`Cor ${index + 1}`}
                data-tip={`Editar cor ${index + 1}`}
                onFocus={() => setSelectedColor(index)}
                onClick={() => setSelectedColor(index)}
                onColor={(hex) => {
                  draggingColor.current = true;
                  setDraft((current) => ({
                    ...current,
                    colors: current.colors.map((c, i) =>
                      i === index ? hex : c,
                    ),
                  }));
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className="rgb-icon-button rgb-add-color"
            disabled={draft.colors.length >= 8}
            aria-label="Adicionar cor"
            onClick={() => {
              setSelectedColor(draft.colors.length);
              update({ colors: [...draft.colors, "#00c8ff"] });
            }}
          >
            <Plus size={18} />
          </button>
        </div>
        <div className="rgb-color-tools">
          <span>
            Cor {selectedColor + 1} ·{" "}
            {draft.colors[selectedColor].toUpperCase()}
          </span>
          <button
            type="button"
            disabled={draft.colors.length <= 2}
            onClick={() => {
              update({
                colors: draft.colors.filter((_, i) => i !== selectedColor),
              });
              setSelectedColor(Math.max(0, selectedColor - 1));
            }}
          >
            <Trash2 size={12} /> Remover cor
          </button>
        </div>
      </fieldset>
      <fieldset>
        <legend>Meus perfis</legend>
        <div className="rgb-profile-save">
          <input
            maxLength={32}
            placeholder="Nome do perfil"
            aria-label="Nome do perfil RGB"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="button" disabled={!name.trim()} onClick={saveProfile}>
            Salvar perfil
          </button>
        </div>
        <div className="rgb-profile-list">
          {saved.map((profile) => (
            <div key={profile.name}>
              <button
                type="button"
                onClick={() => {
                  setDraft(normalizeRgbConfig(profile.config));
                  setSelectedColor(0);
                  setName(profile.name);
                  setMessage("Perfil carregado na prévia.");
                }}
              >
                {profile.name}
                <span
                  aria-hidden="true"
                  style={{
                    background: `linear-gradient(90deg,${profile.config.colors.join(",")})`,
                  }}
                />
              </button>
              <button
                type="button"
                className="rgb-icon-button"
                aria-label={`Excluir perfil ${profile.name}`}
                onClick={() =>
                  setSaved((current) =>
                    current.filter((p) => p.name !== profile.name),
                  )
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <p role="status">
          {message ||
            "Salve até 12 perfis. Usar o mesmo nome substitui o perfil."}
        </p>
      </fieldset>
    </StudioDialog>
  );
}
