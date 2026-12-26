import type { Game, TranslationModel } from "../types";

// Browser-only fixture for documentation screenshots. Never read from the user's library.
export const screenshotGames: Game[] = [
  { id: "demo-moon", name: "To the Moon", iconData: "/docs/screenshots/covers/to-the-moon.jpg", executablePath: "C:\\Jogos de exemplo\\To the Moon\\To the Moon.exe", engine: "RPG Maker", runtime: "XP", architecture: "x86", status: "Pronto", sourceLanguage: "en", targetLanguage: "pb", addedAt: "2026-10-12T12:00:00", lastLaunch: "2026-11-10T19:20:00", modelInstalled: true, flowMode: "direct", integrationStatus: "OCR configurado" },
  { id: "demo-hollow", name: "Hollow Knight", iconData: "/docs/screenshots/covers/hollow-knight.jpg", executablePath: "C:\\Jogos de exemplo\\Hollow Knight\\hollow_knight.exe", engine: "Unity", runtime: "Mono", architecture: "x64", status: "Pronto", sourceLanguage: "en", targetLanguage: "pb", addedAt: "2026-10-11T12:00:00", lastLaunch: "2026-11-09T20:40:00", modelInstalled: true, flowMode: "direct", integrationStatus: "BepInEx/XUnity instalado" },
  { id: "demo-stray", name: "Stray", iconData: "/docs/screenshots/covers/stray.jpg", executablePath: "C:\\Jogos de exemplo\\Stray\\Stray.exe", engine: "Unreal", runtime: "UMG Win64", architecture: "x64", status: "Instalação pendente", sourceLanguage: "en", targetLanguage: "pb", addedAt: "2026-10-10T12:00:00", lastLaunch: "2026-11-08T15:00:00", modelInstalled: true, flowMode: "direct", integrationStatus: "Instalar ao iniciar" },
  { id: "demo-omori", name: "OMORI", iconData: "/docs/screenshots/covers/omori.jpg", executablePath: "C:\\Jogos de exemplo\\OMORI\\Game.exe", engine: "RPG Maker", runtime: "MV", architecture: "x64", status: "Novo", sourceLanguage: "en", targetLanguage: "", addedAt: "2026-10-09T12:00:00", modelInstalled: false, flowMode: "direct" },
];

export const screenshotModels: TranslationModel[] = [
  { id: "demo-en-pb", fromCode: "en", fromName: "English", toCode: "pb", toName: "Portuguese (Brazil)", version: "1.9", installed: true, usedBy: 3 },
  { id: "demo-ja-en", fromCode: "ja", fromName: "Japanese", toCode: "en", toName: "English", version: "1.1", installed: true, usedBy: 0 },
  { id: "demo-ja-pb", fromCode: "ja", fromName: "Japanese", toCode: "pb", toName: "Portuguese (Brazil)", version: "1.0", installed: false, usedBy: 0 },
];
