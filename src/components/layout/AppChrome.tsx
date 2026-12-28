import {EngineStatusMenu} from "./EngineStatusMenu";
import {Database,Bug} from "lucide-react";
import {Minus as WindowMinus, Maximize2 as WindowMaximize, X as WindowClose} from 'lucide-react';
import {WindowControlSymbols} from "../ui/WindowControlSymbols";
import type {VisualSettings} from "../../theme/visualSettings";
import { Fragment, useRef, type MouseEvent, type RefObject } from "react";
import { Activity, Box, CircleHelp, Library, Maximize2, Minus, Terminal, X } from "../icons";
import { BarChart3, Settings } from "../icons";
import {defaultMark} from "../../theme/logoDesigns";
import {useBrandLogo} from "../../theme/logo";
import type { EngineHealth, Game } from "../../types";


const navigation = [
  ["Biblioteca", Library], ["Console", Terminal],
  ["Cache",Database], ["Modelos", Box], ["Motores", Activity],
] as const;

export function AppTitlebar({ componentCount, onEngineUpdate, onModels, downloads,notifications,onReport,health, version, updateVersion, onUpdate, onMinimize, onMaximize, onClose, onDrag,visual,page,onNavigate,onAbout,compact }: {
  componentCount?:number;onEngineUpdate?:(engine:string)=>void;onModels?:(ids:string[])=>void;downloads?:React.ReactNode;notifications?:React.ReactNode;onReport?:()=>void;visual:VisualSettings;page:string;onNavigate:(p:string)=>void;onAbout:()=>void;compact:boolean;health: EngineHealth[]; version: string; updateVersion?: string; onUpdate: () => void;
  onMinimize: () => void; onMaximize: () => void; onClose: () => void; onDrag: () => void;
}) {
  const logo=useBrandLogo();
  const horizontal=['top','bottom','titlebar'].includes(visual.layout),actions=horizontal||compact;
  const apple=visual.controls==='apple'&&visual.skin!=='classic98';
  const order=apple?[2,0,1] as const:[0,1,2] as const;
  const handlers=[onMinimize,onMaximize,onClose],labels=['Minimizar','Maximizar','Fechar'];
  const controls=<div className="window-actions window-controls">{order.map(i=><button key={i} onClick={handlers[i]} className={i===2?'close window-close':''} aria-label={labels[i]}>{i===0?<WindowMinus size={16}/>:i===1?<><WindowMaximize className="window-maximize-standard" size={14}/><svg className="window-maximize-corners" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M5 2H2v3m9-3h3v3M2 11v3h3m9-3v3h-3"/></svg></>:<WindowClose size={17}/>}<WindowControlSymbols index={i as 0|1|2}/></button>)}</div>;
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  const isTitleArea = (target: EventTarget) =>
    target instanceof Element && !target.closest("button, a, input, select, textarea, .library-alerts, [role=dialog]");
  return <header className="titlebar"
    onPointerDown={event => {
      if (event.button !== 0 || !isTitleArea(event.target)) return;
      dragOrigin.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const start = dragOrigin.current;
      if (!start || !(event.buttons & 1)) return;
      // Starting a native drag on the first press swallows the double click.
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return;
      dragOrigin.current = null;
      event.currentTarget.releasePointerCapture(event.pointerId);
      onDrag();
    }}
    onLostPointerCapture={() => { dragOrigin.current = null; }}
    onDoubleClick={event => {
      if (event.button === 0 && isTitleArea(event.target)) onMaximize();
    }}>
    <div className="titlebar-leading">
      {apple && controls}
      {visual.layout==="titlebar" && <>
        <img src={logo} alt="SFTranslator" className="titlebar-logo"/>
        <nav className="titlebar-nav">{navigation.map(([label,Icon])=>label==="Motores"?null:<button key={label} aria-label={label} data-tip={label} aria-current={page===label?'page':undefined} onClick={()=>onNavigate(label)}><Icon size={17}/></button>)}</nav>
      </>}
      <EngineStatusMenu componentCount={componentCount} onUpdate={onEngineUpdate} health={health} onModels={onModels??(()=>onNavigate("Modelos"))} onManage={()=>onNavigate("Motores")}/>
    </div>
    <div className="app-title"><strong className="sf-wordmark"><b><i>S</i><i>F</i></b>Translator</strong>{updateVersion && <button type="button" className="titlebar-update" onClick={onUpdate}>Atualização v{updateVersion}</button>}</div>
    <div className="titlebar-trailing">{downloads}{notifications}<button className="report-trigger" aria-label="Relatar problema" data-tip="Relatar problema" onClick={onReport}><Bug size={16}/></button>{actions&&<div className="titlebar-quick-actions"><button onClick={()=>onNavigate('Configurações')} aria-label="Configurações"><Settings size={16}/></button><button onClick={()=>onNavigate('Métricas')} aria-label="Métricas"><BarChart3 size={16}/></button><button onClick={onAbout} aria-label="Sobre"><CircleHelp size={16}/></button></div>}{(visual.controls!=='apple'||visual.skin==='classic98')&&controls}</div>
  </header>;
}

export function AppSidebar({ sidebarRef, width, compact, visual, page, setPage, gamesCount, installedModelCount, sessionRunning, sessionGame, aboutOpen, aboutButtonRef, onAbout, onResize, onToggleWidth }: {
  visual:VisualSettings;sidebarRef: RefObject<HTMLElement>; width: number; compact: boolean; page: string; setPage: (page: string) => void;
  gamesCount: number; installedModelCount: number; sessionRunning: boolean; sessionGame?: Game;
  aboutOpen: boolean; aboutButtonRef: RefObject<HTMLButtonElement>; onAbout: () => void;
  onResize: (event: MouseEvent) => void; onToggleWidth: () => void;
}) {
  const logo=useBrandLogo();
  const horizontal=['top','bottom'].includes(visual.layout);
  return <aside ref={sidebarRef} className={!horizontal&&compact ? "sidebar-compact" : ""} style={{ width:horizontal?'100%':width }}>
    <div className="sidebar-brand"><img data-mark={visual.logo?.id==="auto"?defaultMark:visual.logo?.id} src={logo} alt="SFTranslator"/></div>
    <nav>{navigation.map(([label, Icon],index) => <Fragment key={label}>{index===2&&<span className="nav-group-label">Ferramentas</span>}<button aria-label={label} data-tip={compact ? label : undefined} className={page === label ? "active" : ""} onClick={() => setPage(label)}><Icon size={18}/><span>{label}</span>{label === "Biblioteca" && <b className="nav-count">{gamesCount}</b>}{label === "Console" && sessionRunning && <i className="console-live-dot" aria-label="Sessão ativa"/>}</button></Fragment>)}</nav>
    <div className="sidebar-footer"><button className={page === "Configurações" ? "active" : ""} data-tip="Configurações" aria-label="Configurações" onClick={() => setPage("Configurações")}><Settings size={18}/></button><button className={page === "Métricas" ? "active" : ""} data-tip="Métricas" aria-label="Métricas" onClick={() => setPage("Métricas")}><BarChart3 size={18}/></button><button ref={aboutButtonRef} className={aboutOpen ? "active" : ""} data-tip="Sobre" aria-label="Sobre o SFTranslator" onClick={onAbout}><CircleHelp size={18}/></button></div>
    <div className="sidebar-resizer" role="separator" aria-label="Redimensionar barra lateral" aria-orientation="vertical" onMouseDown={onResize} onDoubleClick={onToggleWidth}/>
  </aside>;
}
