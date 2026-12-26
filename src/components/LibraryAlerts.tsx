import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Bell, FolderSearch, FileSearch, PackageOpen, RefreshCw} from "lucide-react";
import {Artwork} from "./LibraryTools";
import type {Game} from "../types";
import type {Check} from "../pages/Cache";

export function libraryAlerts(games:Game[],checks:Check[],active:string[]){
 const byId=new Map(checks.map(c=>[c.id,c]));
 return games.flatMap(game=>{
   const c=byId.get(game.id);
   if(!c||active.includes(game.id))return [];
   if(!c.missing && !(c.installable&&!c.ready&&game.lastLaunch&&game.modelInstalled))return [];
   return [{game,missing:c.missing}];
 });
}

export function LibraryAlerts({items,locate,install,recheck,discovery}:{discovery?:{folder:string;count:number;error?:string;review:()=>void};items:ReturnType<typeof libraryAlerts>;locate:(g:Game)=>void;install:(g:Game)=>void;recheck:()=>Promise<void>}){
 const total=items.length+(discovery?1:0);
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 const panel=useRef<HTMLElement>(null);
 useEffect(()=>{
   if(!open)return;
   function outside(e:PointerEvent){
     if(!panel.current?.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))setOpen(false);
   }
   function escape(e:KeyboardEvent){if(e.key==="Escape"){setOpen(false);trigger.current?.focus()}}
   document.addEventListener("pointerdown",outside);
   document.addEventListener("keydown",escape);
   panel.current?.focus();
   return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape)};
 },[open]);
 return <>
 <button ref={trigger} className="report-trigger library-bell" aria-expanded={open} aria-label={"Notificações ("+total+")"} data-tip="Notificações" onClick={()=>setOpen(!open)}>
 <Bell size={17}/>{total>0&&<b>{total>99?"99+":total}</b>}
 </button>
 {open&&createPortal(<section ref={panel} tabIndex={-1} className="library-alerts" aria-label="Notificações da biblioteca">
 <header><strong>Notificações ({total})</strong><button disabled={busy} onClick={async()=>{setBusy(true);try{await recheck()}finally{setBusy(false)}}}><RefreshCw size={14}/>{busy?"Verificando…":"Verificar novamente"}</button></header>
 {!total&&<p>Nenhuma pendência na biblioteca.</p>}
 {discovery&&<article>
 <FolderSearch size={20}/>
 <div><strong>{discovery.error?"Pasta indisponível":discovery.count?"Novos jogos ("+discovery.count+")":"Busca incompleta"}</strong>
 <small data-tip={discovery.error||discovery.folder}>{discovery.folder}</small></div>
 <button onClick={()=>{setOpen(false);discovery.review()}}>{discovery.error?"Tentar de novo":"Revisar"}</button>
 </article>}
 {items.map(({game,missing})=><article key={game.id}>
 <span className="alert-art" aria-hidden="true">
   <Artwork game={game}/>
   <i>{missing?<FileSearch size={12}/>:<PackageOpen size={12}/>}</i>
 </span>
 <div><strong data-tip={game.name}>{game.name}</strong><small>{missing?"Executável não encontrado":"Tradução não instalada"}</small><small data-tip={game.executablePath}>{game.executablePath}</small></div>
 <button onClick={()=>{setOpen(false);if(missing)locate(game);else install(game)}}>{missing?"Localizar .exe":"Reinstalar"}</button>
 </article>)}
 </section>,document.body)}
 </>
}