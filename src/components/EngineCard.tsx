import godot from "../assets/engines/godot.svg";
import {
  CheckCircle2,
  CircleAlert,
  Info,
  Gamepad2,
  Download,
} from "lucide-react";
import { LibraryPopover } from "./LibraryTools";
import type { EngineHealth } from "../types";
import rpgMaker from "../assets/engines/rpgmaker.png";
import unreal from "../assets/engines/unreal.svg";
import unity from "../assets/engines/unity.svg";
import renpy from "../assets/engines/renpy.png";
import "../styles/engine-cards.css";

const engines: Record<
  string,
  { image: string; description: string; component: string; mono?: boolean }
> = {
  "RPG Maker": {
    image: rpgMaker,
    description:
      "MV e MZ usam JavaScript. Unite usa XUnity. Versões anteriores usam OCR local.",
    component: "Servidor Argos",
  },
  Godot: {
    image: godot,
    description:
      "Traduz diálogos, escolhas e menus em jogos offline compatíveis com Godot 3.5, 3.6 e 4.",
    component: "GDScript e Argos",
  },
  Unreal: {
    image: unreal,
    mono: true,
    description:
      "Traduz textos UMG em Win64 Shipping. Use apenas em jogos offline sem anticheat.",
    component: "Hook UMG e Argos",
  },
  Unity: {
    image: unity,
    mono: true,
    description:
      "Integra o XUnity ao BepInEx para traduzir jogos Mono e IL2CPP.",
    component: "Tradutor Unity",
  },
  "Ren'Py": {
    image: renpy,
    description:
      "Traduz diálogos e menus em versões modernas e antigas com LibreTranslate e Argos.",
    component: "Hook e servidor",
  },
};

export function EngineLogo({ engine }: { engine: string }) {
  const info = engines[engine];
  return info ? (
    <img
      src={info.image}
      alt=""
      className={info.mono ? "engine-symbol" : undefined}
    />
  ) : (
    <Gamepad2 size={24} />
  );
}

function Check({
  label,
  ok,
  pending,
  uninstalled,
  failed,
}: {
  label: string;
  ok: boolean;
  pending?: boolean;
  uninstalled?: boolean;
  failed?: boolean;
}) {
  const Icon = pending ? Download : ok ? CheckCircle2 : CircleAlert;
  return (
    <div>
      <dt>{label}</dt>
      <dd data-ready={failed ? "failed" : pending ? "pending" : ok}>
        <Icon size={14} />
        {failed
          ? "Falha no modelo"
          : pending
            ? uninstalled ? "Desinstalado" : "Sob demanda"
            : ok
              ? "Encontrado"
              : "Não confirmado"}
      </dd>
    </div>
  );
}

export function EngineCard({
  health: h,
  children,
  menu,
  extraInfo,
  highlighted,
}: {
  health: EngineHealth;
  children?: React.ReactNode;
  menu?: React.ReactNode;
  extraInfo?: string;
  highlighted?: boolean;
}) {
  const info = engines[h.engine];
  const renpy = h.engine === "Ren'Py";
  const component =
    renpy && h.sourceFound !== h.runtimeFound
      ? h.sourceFound
        ? "Servidor de tradução"
        : "Hook Ren’Py"
      : (info?.component ?? "Runtime");
  return (
    <article
      className="engine-card"
      data-highlighted={highlighted}
      tabIndex={highlighted ? -1 : undefined}
    >
      <div className="engine-image" data-engine={h.engine} aria-hidden="true">
        <EngineLogo engine={h.engine} />
      </div>
      <div className="engine-info">
        <div className="engine-heading">
          <h3>{h.engine === "Unreal" ? "Unreal Engine" : h.engine}</h3>
          <LibraryPopover
            label={"Informações de " + h.engine}
            trigger={
              <span
                data-tip={[info?.description ?? h.details, extraInfo]
                  .filter(Boolean)
                  .join(" ")}
              >
                <Info size={15} />
              </span>
            }
          >
            {() => (
              <div className="engine-pop-info">
                <strong>{h.engine}</strong>
                <p>{info?.description ?? h.details}</p>
                {extraInfo && <p>{extraInfo}</p>}
              </div>
            )}
          </LibraryPopover>
          {menu}
        </div>

        <dl>
          {!info && <Check label="Código-fonte" ok={h.sourceFound} />}
          <Check
            label={h.native ? (info?.component ?? "Componentes") : component}
            pending={!!h.native}
            uninstalled={h.native?.registered === false}
            ok={h.runtimeFound && (!info || h.sourceFound)}
          />
          <Check
            label="Modelo offline"
            ok={h.modelFound && !h.modelError}
            failed={h.modelError}
          />
        </dl>
        {children}
      </div>
    </article>
  );
}
