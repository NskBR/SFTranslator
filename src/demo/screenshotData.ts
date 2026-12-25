import type { Game, TranslationModel } from "../types";

// Browser-only fixture for documentation screenshots. Never read from the user's library.
export const screenshotGames: Game[] = [
  { id: "demo-house", name: "House Chores", executablePath: "C:\\Jogos de exemplo\\House Chores\\Game.exe", engine: "RPG Maker", runtime: "MV", architecture: "x64", status: "Pronto", sourceLanguage: "en", targetLanguage: "pb", addedAt: "2026-10-12T12:00:00", lastLaunch: "2026-11-10T19:20:00", modelInstalled: true, flowMode: "direct", integrationStatus: "Plugin instalado" },
  { id: "demo-sarah", name: "Sarah's House", executablePath: "C:\\Jogos de exemplo\\SarahsHouse\\SarahsHouse.exe", engine: "Unity", runtime: "IL2CPP", architecture: "x64", status: "Pronto", sourceLanguage: "en", targetLanguage: "pb", addedAt: "2026-10-11T12:00:00", lastLaunch: "2026-11-09T20:40:00", modelInstalled: true, flowMode: "direct", integrationStatus: "BepInEx/XUnity instalado" },
  { id: "demo-cat", name: "Cat Island Petrichor", executablePath: "C:\\Jogos de exemplo\\CatIslandPetrichor\\CatIsland.exe", engine: "Unreal", runtime: "Win64 Shipping", architecture: "x64", status: "Instalação pendente", sourceLanguage: "en", targetLanguage: "pb", addedAt: "2026-10-10T12:00:00", modelInstalled: true, flowMode: "direct", integrationStatus: "Instalar ao iniciar" },
  { id: "demo-midnight", name: "Midnight Exploration", executablePath: "C:\\Jogos de exemplo\\Midnight Exploration\\Game.exe", engine: "RPG Maker", runtime: "MZ", architecture: "x64", status: "Novo", sourceLanguage: "ja", targetLanguage: "", addedAt: "2026-10-09T12:00:00", modelInstalled: false, flowMode: "direct" },
];

export const screenshotModels: TranslationModel[] = [
  { id: "demo-en-pb", fromCode: "en", fromName: "English", toCode: "pb", toName: "Portuguese (Brazil)", version: "1.9", installed: true, usedBy: 3 },
  { id: "demo-ja-en", fromCode: "ja", fromName: "Japanese", toCode: "en", toName: "English", version: "1.1", installed: true, usedBy: 0 },
  { id: "demo-ja-pb", fromCode: "ja", fromName: "Japanese", toCode: "pb", toName: "Portuguese (Brazil)", version: "1.0", installed: false, usedBy: 0 },
];
