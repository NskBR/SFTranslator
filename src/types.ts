export type Engine = string;

export interface Game {
  id: string;
  name: string;
  executablePath: string;
  engine: Engine;
  runtime?: string;
  suggestedRpgMakerFamily?: string;
  architecture?: string;
  status: "Novo" | "Pronto" | "Atenção" | "Instalação pendente" | "Modelo necessário" | "Em desenvolvimento" | "Em teste";
  sourceLanguage: string;
  targetLanguage: string;
  addedAt: string;
  lastLaunch?: string;
  iconData?: string;
  modelInstalled: boolean;
  detectedLanguage?: string;
  languageConfidence?: number;
  integrationStatus?: string;
  flowMode: "direct" | "chain";
  intermediateLanguage?: string;
  unityCompat?: string;
}

export interface AppSettings {
  enableExperimentalChainedFlow: boolean;
  enableTrayMode: boolean;
  overlayKeys?: Record<string, string>;
  autoScanFolder?: string | null;
  autoScanEnabled?: boolean;
  autoScanSeconds?: number;
  theme: keyof typeof import("./theme/palettes.json");
  appearance: ThemePreferences;
}

export interface ThemePreferences {
  visual?: import("./theme/visualSettings").VisualSettings;
  accent: string | null;
  background: string | null;
  panel: string | null;
  surface: string | null;
  font: "system" | "serif" | "mono";
  gradient: "none" | "aurora" | "sunset" | "ocean" | "cyberpunk";
  gradientAngle: number;
  animations: boolean;
  animatedIcons: boolean;
  iconStyle: "default" | "accent" | "soft";
  imageId: string | null;
  localThemeId: string | null;
  officialThemeId: string | null;
  localThemeVariant: number;
  customCss: string;
}

export interface EngineHealth {
  updateVersion?:string;
  missingModels?: string[];
  modelError?: boolean;
  native?: { registered?: boolean; names: string[]; size: number } | null;
  engine: string;
  sourceFound: boolean;
  runtimeFound: boolean;
  modelFound: boolean;
  development?: boolean;
  details: string;
}

export interface TranslationModel {
  failed?: boolean;
  id: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  toName: string;
  version: string;
  installed: boolean;
  usedBy: number;
}

export type DownloadTask = {id:string;repair?:boolean; modelId:string; name:string; status:"baixando"|"concluído"|"erro"|"cancelado"; cancelling?:boolean; detail:string; progress:number};
export type SessionLine = {time?:string;kind:string; text:string};
