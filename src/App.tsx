import { useSharedComponents } from "./components/SharedComponents";
import {saveCover} from "./hooks/useLibraryMedia";
import {DownloadsMenu} from "./components/DownloadsMenu";
import {LibraryAlerts,libraryAlerts} from "./components/LibraryAlerts";
import {SessionTabs} from "./components/SessionTabs";
import {Feedback} from "./components/Feedback";
import {Cache,type Check} from "./pages/Cache";
import {normalizeVisual,type VisualSettings} from "./theme/visualSettings";
import {useScrollInertia} from "./hooks/useScrollInertia";
import {VisualOutline} from "./theme/VisualOutline";
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { showNotice } from "./components/ui/AppNotice";
import { useNewGames } from "./hooks/useNewGames";
import { useAutoScan, type Preview } from "./hooks/useAutoScan";
import { FolderImport } from "./components/FolderImport";
import { open } from "@tauri-apps/plugin-dialog";
import "country-flag-icons/3x2/flags.css";
import {
  Activity, ChevronLeft, ChevronRight, Gamepad2,
  ChevronDown, LayoutGrid, List, Play, Plus, Search,
  Trash2, Wrench, X, Pencil, Terminal, Square
} from "./components/icons";
import type { AppSettings, EngineHealth, Game, TranslationModel } from "./types";
import type { DownloadTask, SessionLine } from "./types";
import { AboutModal } from "./components/AboutModal";
import {ReleaseNotes} from "./components/ReleaseNotes";
import { UpdateModal, UpdateSettingsRow, useUpdater } from "./components/Updater";
import { LibraryPage } from "./pages/LibraryPage";
import { GameDetails, Wizard } from "./pages/GameConfig";
import { engineModelStatus } from "./domain/engineModelStatus";
import { Models } from "./pages/Models";
import { useEngineCatalog } from "./hooks/useEngineCatalog";
import { EngineManager } from "./pages/EngineManager";
import { EmptyPage, SessionPage } from "./pages/UtilityPages";
import { SettingsPage } from "./pages/Settings";
import { MetricsPage } from "./pages/Metrics";
import { isTestOnlyGame } from "./engines";
import { renderTheme, themeKey } from "./theme/themeTransition";
import { initialSettings, isThemeId } from "./theme/presets";
import { AppSidebar, AppTitlebar } from "./components/layout/AppChrome";
import { useLibraryPreferences } from "./hooks/useLibraryPreferences";
import { useSidebarWidth } from "./hooks/useSidebarWidth";
import { screenshotGames, screenshotModels } from "./demo/screenshotData";

const screenshotMode = import.meta.env.DEV && new URLSearchParams(window.location.search).has("screenshot-demo");

function App({ bootSettings }: { bootSettings?: AppSettings }) {
  const updater = useUpdater();
  const [page, setPage] = useState(() => screenshotMode && new URLSearchParams(window.location.search).get("page") === "modelos" ? "Modelos" : "Biblioteca");
  const [aboutOpen, setAboutOpen] = useState(false);
  const aboutButtonRef = useRef<HTMLButtonElement>(null);
  const [games, setGames] = useState<Game[]>(screenshotMode ? screenshotGames : []);
  const [catalogFocus,setCatalogFocus]=useState<string[]>();
  useEffect(()=>{if(page!=="Modelos")setCatalogFocus(undefined)},[page]);
  const [health, setHealth] = useState<EngineHealth[]>([]);
  const [models, setModels] = useState<TranslationModel[]>(screenshotMode ? screenshotModels : []);
  const [settings, setSettings] = useState<AppSettings>(() => {
    if (bootSettings) return bootSettings;
    try {
      const cached = localStorage.getItem("sftranslator_theme");
      const theme = isThemeId(cached) ? cached : "amber";
      return { ...initialSettings, theme };
    } catch { return initialSettings; }
  });
  const [visualPreview,setVisualPreview]=useState<VisualSettings|null>(null);
  const visual=visualPreview??normalizeVisual(settings.appearance.visual);
  useScrollInertia(visual.inertia,visual.strength);
  useEffect(()=>{const preview=(e:Event)=>setVisualPreview((e as CustomEvent<VisualSettings>).detail);window.addEventListener('sft-visual-preview',preview);return()=>window.removeEventListener('sft-visual-preview',preview);},[]);
  const settingsSaveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Todos");
  const { view: libraryView, sort: librarySort, changeView: changeLibraryView, changeSort: changeLibrarySort } = useLibraryPreferences();
  const [toast, setToast] = useState<string>();
  const [scanFolder, setScanFolder] = useState<{folder:string;initial?:Preview;onlyNew?:boolean}>();
  const [selectedGame, setSelectedGame] = useState<Game>();
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [sessionGame, setSessionGame] = useState<Game>();
  const [reporting,report]=useState(false);
  const [checks,check]=useState<Check[]>([]);
  const [tabs,setTabs]=useState<Record<string,{game:Game;running:boolean;lines:SessionLine[];dismissedDiagnosis?:SessionLine}>>({});
  const activeKey=Object.keys(tabs).filter(id=>tabs[id].running).join(",");
  const active=useMemo(()=>activeKey?activeKey.split(","):[],[activeKey]);
  const sessionRunning=active.length>0;
  const current=sessionGame&&tabs[sessionGame.id];
  const showConsole=(game:Game)=>{setSessionGame(game);setPage("Console")};
  function append(id:string,line:SessionLine,end=false){
    line={...line,time:new Date().toLocaleTimeString("pt-BR")};
    setTabs(prev=>{const tab=prev[id];if(!tab)return prev;
      return {...prev,[id]:{...tab,running:!end&&tab.running,lines:[...tab.lines.slice(-499),line]}}});
  }
  const { sidebarRef, width: sidebarWidth, resizing: isResizingSidebar, compact: isSidebarCompact, startResize: startSidebarResize, toggleWidth: toggleSidebarWidth } = useSidebarWidth(visual.layout);
  const inTauri = "__TAURI_INTERNALS__" in window;
  const engineCatalog=useEngineCatalog(inTauri&&!screenshotMode);
  const shared=useSharedComponents(inTauri&&!screenshotMode,engineCatalog.modules,health);
  const [engineFocus,setEngineFocus]=useState<{engine:string}>();
  useEffect(()=>{if(page!=="Motores")setEngineFocus(undefined)},[page]);
  const { newIds, markImported, markSeen } = useNewGames();
  const [scanRequest, requestScan] = useState(0);
  const discovery = useAutoScan(inTauri && !screenshotMode && settings.autoScanEnabled
    ? settings.autoScanFolder || undefined : undefined, !!scanFolder, games, scanRequest, settings.autoScanSeconds, setToast);
  const appWindow = inTauri ? getCurrentWindow() : undefined;

  const wipeTheme = useRef(false);
  useEffect(() => {
    void renderTheme(settings, wipeTheme.current);
    wipeTheme.current = false;
    try { localStorage.setItem("sftranslator_theme", settings.theme); } catch { /* noop */ }
  }, [settings]);

  useEffect(() => {
    if (!inTauri) return;
    const current = getCurrentWindow();
    let live = true;
    const updateShape = async () => {
      const maximized = await current.isMaximized();
      if (live) document.documentElement.dataset.windowMaximized = maximized ? "true" : "false";
    };
    void updateShape();
    const resize = current.onResized(() => { void updateShape(); });
    return () => { live = false; void resize.then(unlisten => unlisten()); };
  }, [inTauri]);

  const alerts=useMemo(()=>libraryAlerts(games,checks,active),[games,checks,active]);
  const missingIds=useMemo(()=>new Set(alerts.filter(a=>a.missing).map(a=>a.game.id)),[alerts]);
  async function scan(gameId?:string){
    const data=await invoke<Check[]>("check_library",{gameId,sizes:false});
    if(!gameId)check(data);
    else if(data.length) check(prev=>[...prev.filter(c=>c.id!==gameId),...data]);
    return data;
  }
  async function locate(game:Game){
    try{
      const path=await open({title:"Localizar "+game.name,filters:[{name:"Executável",extensions:["exe"]}]});
      if(!path||typeof path!=="string")return;
      if (!await showNotice({
        kind: "link", title: "Vincular cache ao executável?", action: "Vincular cache",
        message: `Confirme que o arquivo abaixo é de “${game.name}”. A verificação identifica o motor, mas não garante que o jogo seja o mesmo.`,
        detail: path,
      })) return;
      const next=await invoke<Game>("relocate_game",{gameId:game.id,path});
      setTabs(old=>old[next.id]?{...old,[next.id]:{...old[next.id],game:next}}:old);
      setSessionGame(g=>g?.id===next.id?next:g);
      await refresh();
      const c=(await scan()).find(v=>v.id===next.id);
      if(!c?.ready&&next.modelInstalled)await launchGame(next);
      else setToast(c?.ready?"Executável atualizado. Cache preservado.":"Caminho atualizado. Configure o modelo antes de instalar.");
    }catch(e){setToast(String(e))}
  }
  async function recheck(){
    try{await scan()}catch(e){setToast(String(e))}
  }
  useEffect(()=>{
    if(inTauri&&!screenshotMode&&games.length)void recheck();
  },[games,page==="Cache"]);
  const refresh = async () => {
    const results = await Promise.allSettled([
      invoke<Game[]>("list_games").then(setGames),
      invoke<EngineHealth[]>("engine_health").then(setHealth),
      invoke<TranslationModel[]>("list_models").then(setModels),
      invoke<AppSettings>("get_settings").then(setSettings),
    ]);
    const errors = results.filter(result => result.status === "rejected");
    if (errors.length) throw new Error(errors.map(result => String(result.reason)).join("; "));
  };
  useEffect(() => {
    if (inTauri && !screenshotMode) refresh().catch(e => setToast(String(e)));
    else setHealth([
      { engine: "Ren'Py", sourceFound: true, runtimeFound: true, modelFound: true, details: "Hook moderno e legado; servidor local LibreTranslate/Argos." },
      { engine: "Unity", sourceFound: true, runtimeFound: true, modelFound: false, details: "Instalador BepInEx/XUnity para Mono e IL2CPP." },
      { engine: "RPG Maker", sourceFound: true, runtimeFound: true, modelFound: false, details: "MV/MZ e Unite com integração local; versões antigas com OCR local e sobreposição." },
      { engine: "Godot", sourceFound: true, runtimeFound: true, modelFound: true, development: false, details: "Godot 3.5, 3.6 e 4 · PCK externo ou integrado. Use apenas em jogos offline compatíveis." },
      { engine: "Unreal", sourceFound: true, runtimeFound: true, modelFound: false, development: false, details: "Tradução UMG para pacotes Unreal Win64 Shipping." }
    ]);
  }, []);
  useEffect(() => {
    if (!inTauri) return;
    const cleanups = Promise.all([
      listen<{taskId:string;progress:number}>("model-download-progress", event => setDownloads(tasks => tasks.map(task => task.status==="baixando" && task.id === event.payload.taskId ? {...task, progress:event.payload.progress, detail:event.payload.progress < 100 ? `Baixando pacote… ${event.payload.progress}%` : "Finalizando instalação…"} : task))),
      listen<{taskId:string;progress:number;name:string}>("native-progress", ({payload:p}) =>
        setDownloads(tasks=>tasks.map(t=>t.id===p.taskId&&t.status==="baixando"
          ? {...t,progress:p.progress,detail:p.progress===99?"Verificando e instalando…":p.name+" · "+p.progress+"%"}:t))),
      listen<SessionLine&{gameId:string}>("session-log",({payload})=>append(payload.gameId,payload)),
      listen<{code:number;gameId:string}>("session-ended",({payload})=>{
        append(payload.gameId,{kind:"system",text:"Processo encerrado com código "+payload.code+"."},true);
        void refresh().catch(e=>setToast(String(e)));
      })
    ]);
    return () => { cleanups.then(items => items.forEach(cleanup => cleanup())); };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(undefined), 4500);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  useEffect(() => {
    if (!appWindow) return;
    appWindow.setAlwaysOnTop(sessionRunning).catch(() => undefined);
    return () => { appWindow.setAlwaysOnTop(false).catch(() => undefined); };
  }, [appWindow, sessionRunning]);

  const addGame = async (engineHint?: string): Promise<Game | undefined> => {
    const selected = await open({ multiple: false, filters: [{ name: "Executável do jogo", extensions: ["exe"] }] });
    if (!selected) return undefined;
    try {
      const game = await invoke<Game>("add_game", { executablePath: selected, engineHint });
      await refresh();
      setToast(`${game.name} adicionado como ${game.engine}.`);
      return game;
    } catch (e) { setToast(String(e)); return undefined; }
  };

  const chooseGamesFolder = async () => {
    try {
      const path = await open({ directory: true, multiple: false, title: "Escanear pasta de jogos" });
      if (path) setScanFolder({folder:path});
    } catch (error) { setToast(String(error)); }
  };

  const beginAddGame = async () => {
    setSelectedGame(undefined);
    const game = await addGame();
    if (!game) return;
    if (game.engine === "Unreal" && isTestOnlyGame(game)) {
      setPage("Biblioteca");
      setToast(`${game.name} cadastrado para teste de reconhecimento. Este pacote não atende aos requisitos da tradução Unreal Win64.`);
      return;
    }
    setSelectedGame(game);
    setPage("Adicionar jogo");
  };

  const configureGame = async (game: Game, sourceLanguage: string, targetLanguage: string, flowMode: "direct"|"chain", intermediateLanguage?: string, rpgMakerFamily?: string, unityCompat?: string) => {
    try {
      const testOnly = isTestOnlyGame({...game,runtime:rpgMakerFamily||game.runtime});
      const pairs = flowMode === "chain" ? [[sourceLanguage, "en"], ["en", targetLanguage]] : [[sourceLanguage, targetLanguage]];
      for (const [from, to] of pairs) {
        const requiredModel = models.find(model => model.fromCode === from && model.toCode === to);
        if (!requiredModel) throw new Error(`Fluxo indisponível: ${from.toUpperCase()} → ${to.toUpperCase()}`);
        if (!testOnly && !requiredModel.installed && !await downloadModel(requiredModel)) return;
      }
      const updated = await invoke<Game>("configure_game", { gameId: game.id, sourceLanguage, targetLanguage, flowMode, intermediateLanguage, rpgMakerFamily, unityCompat });
      await refresh(); setSelectedGame(undefined); setPage("Biblioteca");
      setToast(testOnly ? "Jogo cadastrado para teste de reconhecimento." : game.engine === "Unreal" ? "Fluxo Unreal experimental salvo. O hook será atualizado ao iniciar o jogo." : game.engine === "RPG Maker" ? ["95","2000/2003","XP","VX","VX Ace"].includes(rpgMakerFamily||game.runtime||"") ? `Fluxo ${rpgMakerFamily} salvo. O OCR local será iniciado com o jogo.` : `Fluxo ${rpgMakerFamily||game.runtime} salvo. A integração será instalada ao iniciar o jogo.` : updated.modelInstalled ? "Configuração salva. O fluxo está disponível." : "Configuração salva. Baixe o fluxo necessário em Modelos.");
    } catch (e) { setToast(String(e)); }
  };

  const updateSettings = (next: AppSettings) => {
    wipeTheme.current = themeKey(next) !== themeKey(settings);
    setVisualPreview(null);setSettings(next);
    if (!inTauri || screenshotMode) return;
    settingsSaveQueue.current = settingsSaveQueue.current.catch(() => undefined).then(() =>
      invoke<AppSettings>("update_settings", { settings: next })
    ).catch(error => { setToast(String(error)); });
  };

  const deleteModel = async (model: TranslationModel) => {
    if (!await showNotice({
      kind: "delete", title: `Excluir modelo de ${model.fromName} → ${model.toName}?`, action: "Excluir modelo",
      message: "Os jogos que usam esse modelo voltarão ao estado “Modelo necessário”.",
    })) return;
    try { await invoke("delete_model", { modelId: model.id }); await refresh(); setToast("Modelo removido e jogos dependentes atualizados."); }
    catch (e) { setToast(String(e)); }
  };

  const pendingDownloads = useRef(new Map<string, Promise<boolean>>());
  function downloadModel(model: TranslationModel) {
    const pending = pendingDownloads.current.get(model.id);
    if (pending) return pending;
    const request = installModel(model).finally(()=>pendingDownloads.current.delete(model.id));
    pendingDownloads.current.set(model.id, request);
    return request;
  }

  const nativeTask = downloads.find(t=>t.status==="baixando" && t.modelId.startsWith("native/"));
  async function installNative(engine:string, forGame=false,repair=false) {
    if (nativeTask) {
      setToast("Aguarde o download dos componentes em andamento.");
      return false;
    }
    const info = (await invoke<EngineHealth[]>("engine_health")).find(h=>h.engine===engine);
    if (!info) throw new Error("Motor indisponível.");
    if (!repair && !info.native) return true;
    if (!repair && info.native) {
    const {names,size}=info.native;
    const amount=(size < 1048576 ? size/1024 : size/1048576).toLocaleString("pt-BR",{maximumFractionDigits:1}) + (size < 1048576 ? " KiB" : " MiB");
    if (!await showNotice({
      kind:"install",title:(size?"Instalar componentes de ":"Instalar ")+engine+"?",
      message:size?names.join(" + ")+" · "+amount:"Os componentes já estão disponíveis neste computador.",
      detail:size?"O download será compartilhado entre jogos compatíveis. Depois, os componentes funcionarão offline.":"O motor usará os arquivos compartilhados existentes. Nenhum download necessário.",
      action:!size?(forGame?"Instalar e iniciar":"Instalar"):forGame?"Baixar e iniciar":"Baixar componentes"
    })) return false;
    }
    const id=crypto.randomUUID(), modelId="native/"+engine;
    setDownloads(tasks=>[{id,modelId,repair,name:(repair?"Reparo · ":"Componentes · ")+engine,status:"baixando",detail:"Conectando ao Filebase…",progress:0},...tasks.filter(t=>t.modelId!==modelId||t.status==="baixando")]);
    setToast("Acompanhe o progresso em Downloads.");
    try {
      const ok=await invoke<boolean>("install_native",{engine,taskId:id,repair});
      setDownloads(tasks=>tasks.map(t=>t.id===id?{...t,cancelling:false,status:ok?"concluído":"cancelado",
        progress:ok?100:t.progress,detail:ok?"Componentes instalados.":"Download cancelado."}:t));
      setToast(ok?"Componentes de "+engine+" instalados.":"Download cancelado.");
      return ok;
    } catch(e) {
      setDownloads(tasks=>tasks.map(t=>t.id===id?{...t,status:"erro",cancelling:false,detail:String(e)}:t));
      setToast(String(e));
      return false;
    } finally {
      await invoke<EngineHealth[]>("engine_health").then(setHealth).catch(e=>setToast(String(e)));
      await invoke<typeof engineCatalog.modules>("engine_modules",{action:"list"}).then(engineCatalog.setModules).catch(e=>setToast(String(e)));
    }
  }
  const requestNative = (engine:string) => {void installNative(engine).catch(e=>setToast(String(e)))};
  async function cancelDownload(task: DownloadTask) {
    const mark = (cancelling: boolean) => setDownloads(tasks => tasks.map(item =>
      item.id === task.id && item.status === "baixando" ? {...item, cancelling} : item));
    mark(true);
    try {
      const accepted = task.modelId.startsWith("native/")
        ? await invoke<boolean>("cancel_native",{taskId:task.id})
        : await invoke<boolean>("cancel_model_download", {modelId:task.modelId, taskId:task.id});
      if (!accepted) mark(false);
    } catch (error) {
      mark(false);
      setToast(String(error));
    }
  }

  function retryDownload(task: DownloadTask) {
    if (task.modelId.startsWith("native/")) {
      if(task.repair)void installNative(task.modelId.slice(7),false,true).catch(e=>setToast(String(e)));
      else requestNative(task.modelId.slice(7));
      return;
    }
    const model = models.find(item => item.id === task.modelId);
    if (!model || model.installed) {
      setToast(model ? "Este modelo já está instalado." : "Modelo indisponível no catálogo.");
      return;
    }
    void downloadModel(model);
  }

  async function installModel(model: TranslationModel) {
    const id = crypto.randomUUID();
    setDownloads(tasks => [{ id, modelId:model.id, name: `${model.fromName} → ${model.toName}`, status: "baixando", detail: "Conectando ao catálogo Argos…", progress:0 }, ...tasks.filter(t=>t.modelId!==model.id || t.status==="concluído")]);
    try {
      const installed = await invoke<boolean>("download_model", { modelId: model.id, taskId: id });
      if (installed === false) {
        setDownloads(tasks => tasks.map(task => task.id === id ? {...task, status:"cancelado", cancelling:false, detail:"Download cancelado."} : task));
        return false;
      }
      setDownloads(tasks => tasks.map(task => task.id === id ? {...task, status:"concluído", detail:"Modelo instalado e disponível para todos os jogos.", progress:100} : task));
      setToast(`Modelo ${model.fromName} → ${model.toName} instalado.`);
      await refresh().catch(error=>setToast("Modelo instalado. Falha ao atualizar a lista: "+String(error)));
      return true;
    } catch (e) {
      setDownloads(tasks => tasks.map(task => task.id === id ? {...task, status:"erro", detail:String(e)} : task));
      setToast(String(e));
      return false;
    }
  }

  const launching=useRef(new Set<string>());
  const launchGame = async (game: Game) => {
    if(active.includes(game.id)){showConsole(game);return}
    if (!game.targetLanguage && !isTestOnlyGame(game)) {
      setSelectedGame(game);
      setPage("Adicionar jogo");
      return;
    }
    if(launching.current.has(game.id))return;
    launching.current.add(game.id);
    try{
      const c=(await scan(game.id))[0];
      if(!c)throw new Error("Jogo removido da biblioteca.");
      if(c.error)throw new Error("Cache indisponível. "+c.error);
      if(c.missing){setToast("Executável ausente. Use Localizar .exe na biblioteca ou nas notificações.");return}
      const unrealConfirmed=game.engine==="Unreal"&&!isTestOnlyGame(game);
      if(unrealConfirmed||c?.installable&&!c.ready){
        const warning=unrealConfirmed?" O UE4SS modifica a pasta do jogo. Use apenas em jogos offline sem anticheat.":game.engine==="Godot"?"Use apenas em jogos offline que permitam modificações. O SFTranslator instala um script e cria um override.cfg temporário. Se esse arquivo já existir, a instalação será cancelada.":"";
        const install=!c?.ready;
        if (!await showNotice({
          kind: "install", iconData: game.iconData,
          title: install ? "Instalar tradução?" : "Iniciar com tradução UMG?",
          message: install
            ? `Os componentes de tradução não foram encontrados em “${game.name}”. O SFTranslator vai instalá-los antes de abrir o jogo.`
            : `“${game.name}” será iniciado com tradução UMG.`,
          detail: warning.trim(),
          action: install ? "Instalar e iniciar" : "Iniciar",
        })) return;
      }
      if(inTauri && !isTestOnlyGame(game) && !await installNative(game.engine,true))return;
      setTabs(prev=>({...prev,[game.id]:{game,running:true,lines:[]}}));showConsole(game);
      try{await invoke("launch_game",{gameId:game.id,unrealConfirmed})}
      catch(e){append(game.id,{kind:"error",text:String(e)},true);return}
      await refresh();
    }catch(e){setToast(String(e))}finally{launching.current.delete(game.id)}
  };
  const stopGame = async (game:Game) => {
    try {await invoke("stop_game_session",{gameId:game.id});setToast("Encerrando "+game.name+"…")}
    catch(e){setToast(String(e))}
  };

  const forgetGames = async (ids: string[]) => {
    const removed = new Set(ids);
    for (const id of ids) {
      markSeen(id);
      void saveCover(id).catch(()=>{});
      localStorage.removeItem("sft-fav:"+id);
    }
    setTabs(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => !removed.has(id))));
    if (sessionGame && removed.has(sessionGame.id)) setSessionGame(Object.values(tabs).find(t=>!removed.has(t.game.id))?.game);
    setSelectedGame(undefined);
    check(prev => prev.filter(c => !removed.has(c.id)));
    setGames(prev => prev.filter(g => !removed.has(g.id)));
  };
  const removeGame = async (game: Game) => {
    try {
      await invoke("remove_game", { gameId: game.id });
      await forgetGames([game.id]);
      setToast(`${game.name} foi removido da biblioteca.`);
    } catch (e) { setToast(String(e)); }
  };

  const removeMany = async (items: Game[], missingOnly = false) => {
    try {
      if (missingOnly) {
        const absent = new Set((await scan()).filter(c => c.missing).map(c => c.id));
        items = items.filter(g => absent.has(g.id));
      }
      if (!items.length) { setToast("Nenhum jogo com executável ausente."); return false; }
      if (items.some(g => active.includes(g.id))) { setToast("Encerre os jogos selecionados antes de removê-los."); return false; }
      if (!await showNotice({
        kind: "delete", title: missingOnly ? "Remover jogos sem executável?" : "Remover da biblioteca?",
        message: `Você vai remover ${items.length} ${items.length === 1 ? "cadastro" : "cadastros"}. Os jogos, saves, modelos e caches de tradução serão preservados.`,
        detail: items.slice(0, 4).map(g => g.name).join(" · ") + (items.length > 4 ? ` e mais ${items.length-4}` : ""),
        action: "Remover da biblioteca",
      })) return false;
      const ids = await invoke<string[]>("remove_games", {gameIds: items.map(g => g.id), missingOnly});
      await forgetGames(ids);
      setToast(ids.length === 1 ? "1 cadastro removido." : `${ids.length} cadastros removidos.`);
      if (ids.length !== items.length) await scan();
      return ids.length > 0;
    } catch (e) { setToast(String(e)); return false; }
  };

  const openGameCache = async (game: Game) => {
    try { await invoke("open_game_cache", { gameId: game.id }); }
    catch (e) { setToast(String(e)); }
  };

  const clearGameCache = async (game: Game) => {
    if (active.includes(game.id)) {
      setToast("Encerre o jogo antes de limpar o cache deste fluxo.");
      return;
    }
    const flow = `${game.sourceLanguage.toUpperCase()} → ${game.flowMode === "chain" ? "EN → " : ""}${game.targetLanguage.toUpperCase()}`;
    if (!await showNotice({
      kind: "delete", title: `Limpar cache de “${game.name}”?`, action: "Limpar cache",
      message: `As traduções salvas para ${flow} serão removidas. Os modelos serão preservados.`,
    })) return;
    try { await invoke("clear_game_cache", { gameId: game.id }); await scan(); setToast("Cache de tradução limpo para este fluxo."); }
    catch (e) { setToast(String(e)); }
  };

  useEffect(() => {
    const pickers = Array.from(document.querySelectorAll<HTMLElement>(".installed-flow-list"));
    const cleanups: Array<() => void> = [];
    pickers.forEach(list => {
      const flowButtons = Array.from(list.querySelectorAll<HTMLButtonElement>(":scope > button"));
      const hiddenFlows = flowButtons.slice(2);
      if (!hiddenFlows.length) return;

      const dropdown = document.createElement("div");
      dropdown.className = "installed-flow-dropdown";
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "installed-flow-dropdown-trigger";
      trigger.textContent = `Outros modelos (${hiddenFlows.length})`;
      const menu = document.createElement("div");
      menu.className = "installed-flow-dropdown-menu";

      hiddenFlows.forEach(flow => {
        const labels = Array.from(flow.querySelectorAll("span")).map(item => item.textContent?.trim()).filter(Boolean);
        const option = document.createElement("button");
        option.type = "button";
        option.className = "installed-flow-dropdown-option";
        const flags = flow.querySelector(".flow-flags")?.cloneNode(true);
        if (flags) option.append(flags);
        const label = document.createElement("span");
        label.textContent = labels.length >= 2 ? `${labels[0]} → ${labels[1]}` : "Fluxo instalado";
        option.append(label);
        option.addEventListener("click", () => { flow.click(); menu.classList.remove("open"); });
        menu.append(option);
      });

      trigger.addEventListener("click", () => menu.classList.toggle("open"));
      dropdown.append(trigger, menu);
      list.append(dropdown);
      cleanups.push(() => dropdown.remove());
    });
    return () => cleanups.forEach(cleanup => cleanup());
  }, [page, selectedGame?.id, models]);

  const filtered = useMemo(() => games
    .filter(game => (filter === "Todos" || game.engine === filter) && game.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .sort((left, right) => {
      if(active.includes(left.id)!==active.includes(right.id))return active.includes(left.id)?-1:1;
      if (librarySort.key === "name") {
        const compared = left.name.localeCompare(right.name, "pt-BR", { sensitivity: "base" });
        return (librarySort.direction === "asc" ? compared : -compared) || left.id.localeCompare(right.id);
      }
      const leftDate = Date.parse(left[librarySort.key] || "");
      const rightDate = Date.parse(right[librarySort.key] || "");
      if (!Number.isFinite(leftDate)) return Number.isFinite(rightDate) ? 1 : left.id.localeCompare(right.id);
      if (!Number.isFinite(rightDate)) return -1;
      const compared = librarySort.direction === "desc" ? rightDate - leftDate : leftDate - rightDate;
      return compared || left.id.localeCompare(right.id);
    }), [games, query, filter, librarySort, active]);

  const openGameDetails = (game: Game) => {
    setSelectedGame(game);
    setPage("Biblioteca");
  };

  const engineStatuses=engineModelStatus(health,games,models,downloads).map(item=>{
    const entry=engineCatalog.modules.find(m=>m.engine===item.engine);
    return {...item,updateVersion:entry?.update&&!entry.required?entry.available:undefined};
  });
  const installedModelCount = models.filter(model => model.installed).length;
  const contextText = page === "Biblioteca"
    ? `${games.length} ${games.length === 1 ? "jogo cadastrado" : "jogos cadastrados"} · ${installedModelCount} ${installedModelCount === 1 ? "modelo universal instalado" : "modelos universais instalados"}`
    : page === "Adicionar jogo"
      ? "O executável será analisado antes de qualquer instalação na pasta do jogo."
      : page === "Modelos"
        ? `${installedModelCount} de ${models.length} fluxos do catálogo estão instalados.`
          : page === "Console"
            ? !current ? "Nenhuma sessão aberta." : current.running ? sessionGame && isTestOnlyGame(sessionGame) ? "Jogo aberto para teste, sem tradução ativa." : "Preparação do motor, servidor local e tradução em execução." : "Sessão encerrada; o histórico permanece disponível."
            : page === "Métricas"
              ? "Palavras e resultados registrados em sessões de tradução monitoradas."
            : "SFTranslator monitora os componentes locais dos motores integrados.";

  return <div className="shell"><span className="theme-divider" aria-hidden="true"/><VisualOutline value={visual}/>
    {screenshotMode && <div className="screenshot-demo-label" aria-label="Dados demonstrativos">DEMONSTRAÇÃO · DADOS FICTÍCIOS</div>}
    {reporting&&<Feedback close={()=>report(false)} notify={setToast}/>}
    <AppTitlebar componentCount={shared.count} onEngineUpdate={engine=>{setEngineFocus({engine});setPage("Motores")}} onModels={ids=>{setCatalogFocus([...ids]);setPage("Modelos")}} downloads={<DownloadsMenu tasks={downloads} onCancel={cancelDownload} onRetry={retryDownload} onClearHistory={()=>setDownloads(tasks=>tasks.filter(task=>task.status==="baixando"))} onModels={()=>setPage("Modelos")}/>} notifications={<LibraryAlerts discovery={discovery && {
      count: discovery.preview?.games.length ?? 0, folder: discovery.folder, error: discovery.error,
      review: () => discovery.error ? requestScan(n=>n+1) : setScanFolder({folder:discovery.folder, initial:discovery.preview})
    }} items={alerts} locate={locate} install={launchGame} recheck={async()=>{requestScan(n=>n+1);await recheck()}}/>} onReport={()=>report(true)} visual={visual} page={page} onNavigate={setPage} compact={isSidebarCompact} onAbout={()=>setAboutOpen(true)} health={engineStatuses} version={updater.version} updateVersion={updater.info?.available ? updater.info.latest_version : undefined} onUpdate={() => updater.setOpen(true)} onMinimize={() => { void appWindow?.minimize(); }} onMaximize={() => { void appWindow?.toggleMaximize(); }} onClose={() => { void appWindow?.close(); }} onDrag={() => { void appWindow?.startDragging(); }}/>
    <div className={`workspace ${isResizingSidebar ? "workspace-resizing" : ""}`}>
      <AppSidebar visual={visual} sidebarRef={sidebarRef} width={sidebarWidth} compact={isSidebarCompact} page={page} setPage={setPage} gamesCount={games.length} installedModelCount={installedModelCount} sessionRunning={sessionRunning} sessionGame={sessionGame} aboutOpen={aboutOpen} aboutButtonRef={aboutButtonRef} onAbout={() => setAboutOpen(true)} onResize={startSidebarResize} onToggleWidth={toggleSidebarWidth}/>
      <main>
        {page === "Biblioteca" && (selectedGame
          ? <GameDetails game={selectedGame} models={models} experimentalEnabled={settings.enableExperimentalChainedFlow} onBack={() => setSelectedGame(undefined)} onRemove={() => removeGame(selectedGame)} onSave={configureGame} onOpenCache={() => openGameCache(selectedGame)} onClearCache={() => clearGameCache(selectedGame)}/>
          : <LibraryPage newIds={newIds} onSeen={markSeen} allGames={games} notify={setToast} missingIds={missingIds} onLocate={locate} games={filtered} hasGames={games.length > 0} engineNames={health.filter(item=>!!item.native||(item.sourceFound&&item.runtimeFound)).map(item=>item.engine)} engineAvailability={Object.fromEntries(health.map(item=>[item.engine,!!item.native||(item.sourceFound&&item.runtimeFound)]))} filter={filter} setFilter={setFilter} sort={librarySort} setSort={changeLibrarySort} view={libraryView} onViewChange={changeLibraryView} query={query} setQuery={setQuery} onScanFolder={chooseGamesFolder} onRescan={settings.autoScanFolder ? () => setScanFolder({folder:settings.autoScanFolder!,onlyNew:true}) : undefined} onAddGame={() => beginAddGame()} onSelect={setSelectedGame} onLaunch={launchGame} onStop={stopGame} onDelete={removeGame} onRemoveMany={removeMany} activeGameIds={active} onConsole={showConsole}/>)}
        {page === "Adicionar jogo" && <Wizard existingGame={selectedGame} models={models} experimentalEnabled={settings.enableExperimentalChainedFlow} onSave={configureGame}/>}
        {page === "Modelos" && <Models focusIds={catalogFocus} downloading={downloads.filter(t=>t.status==="baixando").map(t=>t.modelId)} models={models} games={games} onOpenGame={openGameDetails} onDelete={deleteModel} onDownload={downloadModel}/>}
        {page==="Cache"&&<Cache games={games} checks={checks} active={active} open={openGameCache} clear={clearGameCache} locate={locate} launch={launchGame}/>}
        {page==="Console"&&<SessionTabs tabs={Object.values(tabs)} selected={sessionGame?.id} select={showConsole} games={games.filter(g=>!missingIds.has(g.id))} launch={launchGame} close={id=>{
          if(tabs[id]?.running)return;
          setTabs(old=>{const next={...old};delete next[id];return next});
          if(sessionGame?.id===id)setSessionGame(Object.values(tabs).find(t=>t.game.id!==id)?.game);
        }}/>}
        {page === "Console" && sessionGame && current && (
          <SessionPage key={sessionGame.id} dismissedDiagnosis={current.dismissedDiagnosis}
            onDismissDiagnosis={line=>setTabs(old=>{
              const id=sessionGame.id;
              return old[id]?{...old,[id]:{...old[id],dismissedDiagnosis:line}}:old;
            })}
            onFixApplied={updated=>{
            setTabs(old=>({...old,[updated.id]:{...old[updated.id],game:updated}}));
            setGames(list=>list.map(g=>g.id===updated.id?updated:g));
            setSessionGame(current=>current?.id===updated.id?updated:current);
          }} game={sessionGame} lines={current.lines} running={current.running} onRestart={() => launchGame(sessionGame)} onStop={()=>stopGame(sessionGame)}/>
        )}
        {page === "Console" && !sessionGame && <div className="session-page console-welcome"><section className="terminal">
          <div className="terminal-head"><span>Saída do tradutor</span><span>Aguardando sessão</span></div>
          <div className="terminal-output"><p><i>›</i>{games.length?"Escolha um jogo em Nova sessão para acompanhar a tradução.":"Adicione um jogo à biblioteca para iniciar uma sessão."}</p>
          <p className="system"><i>›</i>Cada jogo terá sua própria aba com mensagens, traduções e erros.</p>
            <div className="recent-sessions">{games.filter(g=>g.lastLaunch&&g.modelInstalled&&!missingIds.has(g.id)).sort((a,b)=>Date.parse(b.lastLaunch!)-Date.parse(a.lastLaunch!)).slice(0,4).map(g=><button key={g.id} onClick={()=>launchGame(g)} data-tip={"Iniciar "+g.name}>{g.iconData?<img src={g.iconData} alt=""/>:<Play size={16}/>}<span>{g.name}<small>Iniciar · {g.engine}</small></span></button>)}</div></div>
        </section></div>}
        {page === "Motores" && <EngineManager shared={shared} catalog={engineCatalog} focus={engineFocus} onRepair={e=>installNative(e,false,true)} onChanged={()=>invoke<EngineHealth[]>("engine_health").then(setHealth)} onInstall={requestNative} activeDownload={nativeTask} health={engineStatuses} games={games} running={sessionRunning}/>}
        {page === "Configurações" && <SettingsPage libraryTools={
          <section className="settings-panel preference-row">
            <div><h2>Limpar biblioteca</h2><p>Remova cadastros sem apagar arquivos, saves ou traduções.</p></div>
            <div className="library-cleanup">
              <button className="secondary" disabled={!games.length} onClick={() => removeMany(games, true)}>Remover sem executável</button>
              <button className="secondary batch-delete" disabled={!games.length} onClick={() => removeMany(games)}>Remover todos os jogos</button>
            </div>
          </section>
        } navigate={setPage} settings={settings} onChange={updateSettings} updates={<UpdateSettingsRow updater={updater}/>} onError={setToast}/>}
        {page === "Métricas" && <MetricsPage games={games} demo={screenshotMode}/>}
        <footer className="context-bar"><span><Activity size={14}/>{contextText}</span><b>{sessionRunning ? active.length===1?"1 sessão ativa":active.length+" sessões ativas" : "Pronto"}</b></footer>
      </main>
    </div>

    {aboutOpen && <AboutModal
      version={updater.version}
      onClose={() => { setAboutOpen(false); aboutButtonRef.current?.focus(); }}
    />}
    {!screenshotMode && <ReleaseNotes version={updater.version}/>}<UpdateModal updater={updater} gameRunning={sessionRunning}/>
    {scanFolder && <FolderImport {...scanFolder} onClose={() => setScanFolder(undefined)}
      onImported={(added, skipped) => {
        markImported(added);
        setScanFolder(undefined);
        setGames(current => [...current, ...added.filter(game => !current.some(g => g.id === game.id))]);
        setToast(`Jogos adicionados: ${added.length}.${skipped ? " Ignorados por alteração ou duplicidade: " + skipped + "." : ""}`);
      }}/>}
    {toast && <div className="toast" onClick={() => setToast(undefined)}>{toast}<X size={15}/></div>}
  </div>;
}

export default App;
