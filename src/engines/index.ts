import { renpyPresentation } from "./renpy";
import { unityPresentation } from "./unity";
import { rpgMakerPresentation } from "./rpgmaker";
import { unrealPresentation } from "./unreal";
import type { Game } from "../types";

export interface EnginePresentation {
  name: string;
  coverClass: string;
  cacheLabel: (source: string, target: string) => string;
  translationAvailable?: boolean;
}

const presentations: EnginePresentation[] = [renpyPresentation, unityPresentation, rpgMakerPresentation, unrealPresentation, {
  name: "Godot",
  translationAvailable: true,
  coverClass: "generic",
  cacheLabel: (source, target) => `${source} → ${target}`,
}];

export const engineNames = presentations.map(engine => engine.name);

export function isTestOnlyGame(game: Pick<Game, "engine" | "runtime" | "executablePath">): boolean {
  return game.engine === "Unreal" && game.runtime !== "UMG Win64";
}

export function enginePresentation(name: string): EnginePresentation {
  return presentations.find(engine => engine.name === name) ?? {
    name,
    coverClass: "generic",
    cacheLabel: (source, target) => `${source} → ${target}`,
  };
}
