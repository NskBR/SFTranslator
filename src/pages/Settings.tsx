import { OverlayKeys } from "../components/OverlayKeys";
import { UiSelect } from "../components/LanguageControls";
import { open } from "@tauri-apps/plugin-dialog";
import { Debug } from "../components/Feedback";
import { motion, useReducedMotion } from "motion/react";
import {
  Bug,
  Download,
  ChevronRight,
  Database,
  Box,
  Monitor,
  ArrowRight,
  Folder,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, RefreshCw, Settings } from "../components/icons";
import { Languages, Palette } from "../components/icons";
import type { AppSettings } from "../types";

import { AppearanceSettings } from "../theme/AppearanceSettings";

type SettingsTab =
  | "appearance"
  | "translation"
  | "files"
  | "updates"
  | "app"
  | "debug";
type StoragePaths = { data: string; models: string };

const scanIntervals = [
  { value: "0", label: "Tempo real" },
  ...[5, 10, 30].map(s => ({ value: String(s), label: s + " segundos" })),
  { value: "60", label: "1 minuto" },
  ...[5, 15, 30, 60].map(m => ({ value: String(m * 60), label: m + " minutos" })),
];

const tabs = [
  { id: "translation", label: "Tradução", Icon: Languages },
  { id: "appearance", label: "Personalização", Icon: Palette },
  { id: "files", label: "Arquivos", Icon: FolderOpen },
  { id: "app", label: "Aplicativo", Icon: Settings },
  { id: "debug", label: "Debug", Icon: Bug },
  { id: "updates", label: "Atualização", Icon: Download },
] as const;

export function SettingsPage({
  settings,
  onChange,
  updates,
  libraryTools,
  onError,
  navigate,
}: {
  settings: AppSettings;
  onChange: (settings: AppSettings) => void;
  updates: ReactNode;
  libraryTools?: ReactNode;
  navigate: (page: string) => void;
  onError: (message: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(tabs[0].id);
  const reduced = useReducedMotion();
  const animate =
    !reduced &&
    settings.appearance.animations &&
    settings.appearance.visual?.motion !== false;
  const [paths, setPaths] = useState<StoragePaths>();

  useEffect(() => {
    if (activeTab !== "files" || paths || !("__TAURI_INTERNALS__" in window))
      return;
    invoke<StoragePaths>("storage_paths")
      .then(setPaths)
      .catch((error) => onError(String(error)));
  }, [activeTab, paths, onError]);

  const openFolder = async (kind: "data" | "models") => {
    try {
      await invoke("open_storage_folder", { kind });
    } catch (error) {
      onError(String(error));
    }
  };

  const chooseScanFolder = async () => {
    try {
      const folder = await open({ directory: true, multiple: false, title: "Pasta de jogos" });
      if (folder) onChange({ ...settings, autoScanFolder: folder, autoScanEnabled: true });
    } catch (error) { onError(String(error)); }
  };
  const autoScan = !!(settings.autoScanEnabled && settings.autoScanFolder);
  const seconds = settings.autoScanSeconds ?? 900;
  const translation = activeTab === "translation";
  const enabled = translation
    ? settings.enableExperimentalChainedFlow
    : !!settings.enableTrayMode;
  return (
    <div className="page settings-page preferences">
      <nav className="preference-tabs" aria-label="Categorias de configurações">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? "page" : undefined}
            onClick={() => setActiveTab(id)}
          >
            {activeTab === id &&
              (animate ? (
                <motion.i
                  layoutId="settings-indicator"
                  transition={{ type: "spring", stiffness: 490, damping: 39 }}
                />
              ) : (
                <i />
              ))}
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div key={activeTab} className="settings-content">
        {activeTab === "appearance" && (
          <AppearanceSettings
            settings={settings}
            onChange={onChange}
            onError={onError}
          />
        )}
        {(translation || activeTab === "app") && (
          <>
            <section className="settings-panel preference-row">
              <div className="settings-panel-icon">
                {translation ? <Languages size={19} /> : <Monitor size={19} />}
              </div>
              <div>
                <h2>
                  {translation
                    ? "Tradução via inglês"
                    : "Manter na bandeja ao fechar"}
                </h2>
                <p>
                  {translation
                    ? "Mostra a opção experimental de usar dois modelos. Os jogos já configurados mantêm o fluxo atual."
                    : "As traduções continuam em segundo plano. Para encerrar, escolha “Sair” no ícone da bandeja."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={
                  translation
                    ? "Ativar fluxo encadeado experimental"
                    : "Ativar modo bandeja"
                }
                className={`switch ${enabled ? "on" : ""}`}
                onClick={() =>
                  onChange(
                    translation
                      ? { ...settings, enableExperimentalChainedFlow: !enabled }
                      : { ...settings, enableTrayMode: !enabled },
                  )
                }
              >
                <i />
              </button>
            </section>
            {translation ? (
              <>
                <OverlayKeys value={settings.overlayKeys} onChange={overlayKeys => onChange({...settings, overlayKeys})} />
                <div className="route-example">
                  Japonês <ArrowRight size={15} /> Inglês{" "}
                  <ArrowRight size={15} /> Português
                </div>
                <div className="pref-links">
                  {(
                    [
                      ["Modelos", Box],
                      ["Cache", Database],
                    ] as const
                  ).map(([label, Icon]) => (
                    <button key={label} onClick={() => navigate(label)}>
                      <Icon size={18} />
                      {label}
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="tray-preview">
                <span>Ao fechar a janela</span>
                <ArrowRight size={16} />
                <strong>
                  {enabled
                    ? "Minimizar para a bandeja"
                    : "Encerrar o aplicativo"}
                </strong>
              </div>
            )}
          </>
        )}
        {activeTab === "files" && (
          <section className="settings-panel preference-row">
            <div className="settings-panel-icon"><RefreshCw size={18} /></div>
            <div>
              <h2>Busca automática de jogos</h2>
              <p>Verifica a pasta e as subpastas ao abrir o app. Revise os novos jogos no sino antes de importar.</p>
              {settings.autoScanFolder && <code data-tip={settings.autoScanFolder}>{settings.autoScanFolder}</code>}
            </div>
            <div className="auto-scan-controls">
              <button className="secondary" onClick={chooseScanFolder}>
                <FolderOpen size={16} />{settings.autoScanFolder ? "Alterar pasta" : "Escolher pasta"}
              </button>
              <button type="button" role="switch" aria-label="Busca automática de jogos"
                aria-checked={autoScan} className={`switch ${autoScan ? "on" : ""}`}
                onClick={() => settings.autoScanFolder
                  ? onChange({...settings, autoScanEnabled: !autoScan})
                  : void chooseScanFolder()}><i /></button>
            </div>
            {autoScan && <div className="scan-frequency">
              <div>
                <h2>Frequência da busca</h2>
                <p>{seconds === 0
                  ? "Aguarda mudanças na pasta e agrupa alterações antes de verificar."
                  : seconds < 60
                    ? "Intervalos curtos podem aumentar o uso do disco. Para pastas grandes, prefira tempo real."
                    : "O intervalo começa ao terminar cada busca."}</p>
              </div>
              <UiSelect ariaLabel="Frequência da busca" searchable={false}
                options={scanIntervals} value={String(seconds)}
                onChange={value => onChange({...settings, autoScanSeconds: Number(value)})} />
            </div>}
          </section>
        )}
        {activeTab === "files" && libraryTools}
        {activeTab === "files" &&
          (["data", "models"] as const).map((kind) => (
            <section key={kind} className="settings-panel preference-row">
              <div className="settings-panel-icon">
                {kind === "data" ? <Folder size={18} /> : <Box size={18} />}
              </div>
              <div>
                <h2>
                  {kind === "data"
                    ? "Dados do aplicativo"
                    : "Modelos de tradução"}
                </h2>
                <code data-tip={paths?.[kind]}>
                  {paths?.[kind] ||
                    ("__TAURI_INTERNALS__" in window
                      ? "Carregando…"
                      : "Disponível no aplicativo")}
                </code>
              </div>
              <button
                className="secondary"
                disabled={!paths}
                onClick={() => void openFolder(kind)}
              >
                <FolderOpen size={16} />
                Abrir pasta
              </button>
            </section>
          ))}
        {activeTab === "updates" && (
          <section className="settings-panel settings-update-panel">
            {updates}
          </section>
        )}
        {activeTab === "debug" && (
          <div className="settings-panel reports-panel">
            <Debug />
          </div>
        )}
      </div>
    </div>
  );
}
