import godot from "../assets/engines/godot.svg";
import { CheckCircle2, CircleAlert, CircleHelp, Gamepad2 } from "lucide-react";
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
    description: "Traduz diálogos, escolhas e menus em jogos offline compatíveis com Godot 3.5, 3.6 e 4.",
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

function Check({ label, ok }: { label: string; ok: boolean }) {
  const Icon = ok ? CheckCircle2 : CircleAlert;
  return (
    <div>
      <dt>{label}</dt>
      <dd data-ready={ok}>
        <Icon size={14} />
        {ok ? "Encontrado" : "Não confirmado"}
      </dd>
    </div>
  );
}

export function EngineCard({ health: h }: { health: EngineHealth }) {
  const info = engines[h.engine];
  const renpy = h.engine === "Ren'Py";
  const component =
    renpy && h.sourceFound !== h.runtimeFound
      ? h.sourceFound
        ? "Servidor de tradução"
        : "Hook Ren’Py"
      : (info?.component ?? "Runtime");
  return (
    <article className="engine-card">
      <div className="engine-image" data-engine={h.engine} aria-hidden="true">
        {info ? (
          <img
            src={info.image}
            alt=""
            className={info.mono ? "engine-symbol" : undefined}
          />
        ) : (
          <Gamepad2 size={34} />
        )}
      </div>
      <div className="engine-info">
        <h3>{h.engine === "Unreal" ? "Unreal Engine" : h.engine}</h3>
        <p data-tip={h.details}>{info?.description ?? h.details}</p>
        <dl>
          {!info && <Check label="Código-fonte" ok={h.sourceFound} />}
          <Check
            label={component}
            ok={h.runtimeFound && (!info || h.sourceFound)}
          />
          <Check label="Modelo offline" ok={h.modelFound} />
        </dl>
      </div>
    </article>
  );
}

export function UpcomingEngineCard() {
  return (
    <article className="engine-card engine-upcoming">
      <div className="engine-image" aria-hidden="true">
        <CircleHelp size={32} />
      </div>
      <div className="engine-info">
        <h3>Novo motor</h3>
        <p>O motor será escolhido em breve.</p>
      </div>
    </article>
  );
}
