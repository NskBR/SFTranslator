import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import { AppTooltip } from "./components/ui/AppTooltip";
import { AppNotice } from "./components/ui/AppNotice";
import type { AppSettings } from "./types";
import { applyTheme } from "./theme/applyTheme";
import "./translator-ui.css";
import "./theme/appearance.css";
import "./styles/visual-system.css";
import "./styles/family-interface.css";
import "./styles/support.css";
import "./styles/notifications.css";
import "./styles/workspace.css";
import "./styles/floating.css";
import "./styles/preferences.css";
import "./styles/motion.css";
import "./styles/brand.css";
import "./styles/logo-editor.css";
import "./styles/studio-dialog.css";
import "./styles/launcher.css";
import "./styles/patches.css";
import "./styles/selection.css";
import "./styles/theme-gallery.css";
import "./styles/insights.css";
import "./styles/rgb.css";

async function start() {
  const inTauri = "__TAURI_INTERNALS__" in window;
  if(inTauri && getCurrentWindow().label.startsWith("overlay-")){
    document.documentElement.classList.add("game-overlay");
    const {GameOverlay}=await import("./components/GameOverlay");
    try { await applyTheme(await invoke<AppSettings>("get_settings")); }
    catch (error) { console.error("Tema da sobreposição indisponível",error); }
    ReactDOM.createRoot(document.getElementById("root")!).render(<GameOverlay/>);
    return;
  }
  let bootSettings: AppSettings | undefined;
  if (inTauri) {
    try {
      bootSettings = await invoke<AppSettings>("get_settings");
      await applyTheme(bootSettings);
    } catch (error) {
      console.error("Não foi possível preparar o tema inicial:", error);
    }
  }
  ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><App bootSettings={bootSettings}/><AppNotice /><AppTooltip /></React.StrictMode>);
  if (inTauri) {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await getCurrentWindow().show();
  }
}

void start().catch(error => console.error("Falha ao iniciar a interface:", error));
