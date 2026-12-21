import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { Activity, ChevronLeft, Download, Gamepad2, Play, Square, Wrench, X } from "../components/icons";
import type { EngineHealth, Game, DownloadTask, SessionLine } from "../types";
import { PageHeading } from "../components/Common";
import { isTestOnlyGame } from "../engines";

function ReportFolder() {
  return <button className="secondary" onClick={()=>void invoke("open_storage_folder",{kind:"reports"}).catch(()=>window.alert("Não foi possível abrir a pasta de relatórios."))}>Relatórios de falha</button>;
}

export function Diagnostics({ health, onAddRpgMaker, onAddUnreal }: { health: EngineHealth[]; onAddRpgMaker: () => void; onAddUnreal: () => void }) {
  return <div className="page"><PageHeading eyebrow="SAÚDE DO SISTEMA" title="Diagnósticos" text="Estado real de cada motor nesta instalação."/><div><ReportFolder/></div><section className="diagnostic-grid">
    {health.map(h=><article key={h.engine} className={h.development?"diag-development":undefined}>
      <div className="diag-head"><div className="panel-icon">{h.development?<Gamepad2 size={20}/>:<Wrench size={20}/>}</div><div><h3>Motor {h.engine}</h3><p>{h.details}</p></div></div>
      {h.engine==="RPG Maker"?<><p className="development-explanation">MV/MZ usam plugin JavaScript; Unite usa BepInEx/XUnity. RPG Maker 95, 2000/2003 e XP/VX/VX Ace usam OCR local com texto sobreposto. O resultado depende dos idiomas OCR instalados no Windows e da janela do jogo; textos desenhados em imagens podem não funcionar.</p><Check label="Servidor Argos integrado" value={h.runtimeFound}/><Check label="Algum modelo offline" value={h.modelFound}/><button className="secondary" onClick={onAddRpgMaker}>Adicionar RPG Maker manualmente</button></>:h.development?<><span className="pill neutral">Unreal experimental · por jogo</span><p className="development-explanation">{h.details} Textos em imagens, interfaces próprias e alguns textos fixos podem permanecer no idioma original.</p><Check label="Hook e Argos empacotados" value={h.runtimeFound}/><Check label="Algum modelo offline" value={h.modelFound}/><button className="secondary" onClick={onAddUnreal}>Adicionar jogo Unreal</button></>:<><Check label="Código-fonte" value={h.sourceFound}/><Check label="Runtime empacotado" value={h.runtimeFound}/><Check label="Modelo offline" value={h.modelFound}/></>}
    </article>)}
    <article className="diag-coming"><div className="diag-head"><div className="panel-icon"><Activity size={20}/></div><div><h3>Próximo motor</h3><p>Ajude a definir qual integração será desenvolvida a seguir.</p></div></div><span className="pill neutral">Votação · em breve</span><p>A votação aparecerá aqui quando a próxima rodada estiver disponível.</p></article>
  </section></div>;
}
function Check({label,value}:{label:string;value:boolean}) { return <div className="check"><span>{label}</span><b className={value?"good":"muted"}>{value?"Encontrado":"Não confirmado"}</b></div>; }
export function DownloadsPage({tasks}:{tasks:DownloadTask[]}) { return <div className="page"><PageHeading eyebrow="OPERAÇÕES" title="Downloads" text="Acompanhe modelos e componentes sem bloquear o restante do aplicativo."/>{tasks.length?<section className="downloads-list">{tasks.map(task=><article key={task.id} className={task.status}><div className="download-status">{task.status==="baixando"?<span className="spinner"/>:task.status==="concluído"?<Activity size={19}/>:<X size={19}/>}</div><div className="download-copy"><h3>{task.name}</h3><p>{task.detail}</p>{task.status==="baixando"&&<div className="progress-track"><i style={{width:`${task.progress}%`}}/></div>}</div><span className="download-label">{task.status}</span></article>)}</section>:<section className="empty-card compact"><div className="panel-icon"><Download size={24}/></div><h2>Nenhum download por enquanto</h2><p>Os modelos iniciados em Modelos Universais aparecerão aqui.</p></section>}</div>; }
const unityFixes:Record<string,string>={
  scene:"Desativa a varredura de texturas do XUnity na troca de cena e mantém a tradução de texto.",
  reduced:"Reduz as interceptações do XUnity. Alguns textos podem ficar sem tradução.",
  minimal:"Desativa também o TextMesh Pro. Textos que usam esse componente ficarão sem tradução."
};

export function SessionPage({game,lines,running,onBack,onRestart,onStop,onFixApplied}:{onFixApplied:(game:Game)=>void;game:Game;lines:SessionLine[];running:boolean;onBack:()=>void;onRestart:()=>void;onStop:()=>void}) {
  const testOnly=isTestOnlyGame(game);
  const [saving,setSaving]=useState(false);
  const [fixError,setFixError]=useState("");
  const fix=lines.find(line=>line.kind==="unity-fix")?.text;
  const applied=!!fix&&game.unityCompat===fix;
  useEffect(()=>setFixError(""),[game.id,running]);
  const applyFix=async()=>{
    if(!fix||saving||running||applied)return;
    setSaving(true);setFixError("");
    try { onFixApplied(await invoke<Game>("apply_unity_fix",{gameId:game.id,mode:fix})); }
    catch(error){setFixError(String(error));}
    finally {setSaving(false);}
  };
  const diagnosis=lines.find(line=>line.kind==="diagnosis");
  const outputRef=useRef<HTMLDivElement>(null);
  const followOutput=useRef(true);

  useEffect(()=>{
    followOutput.current=true;
    const output=outputRef.current;
    if(output) output.scrollTop=output.scrollHeight;
  },[game.id]);

  useEffect(()=>{
    if(!followOutput.current)return;
    const frame=requestAnimationFrame(()=>{
      const output=outputRef.current;
      if(output) output.scrollTop=output.scrollHeight;
    });
    return()=>cancelAnimationFrame(frame);
  },[lines]);

  const updateScrollFollow=()=>{
    const output=outputRef.current;
    if(!output)return;
    followOutput.current=output.scrollHeight-output.scrollTop-output.clientHeight<=24;
  };

  return <div className="session-page">
    <header><button className="back-button" onClick={onBack}><ChevronLeft size={15}/>Biblioteca</button><div className="session-actions"><div><span className={`session-dot ${running?"live":""}`}/><b>{game.name}</b><small>{running?(testOnly?"teste sem tradução":game.engine==="RPG Maker"?`tradução ${game.runtime} experimental`:"tradução em tempo real"):"jogo encerrado"}</small></div>{running?<button className="stop-action session-stop" onClick={onStop}><Square size={12} fill="currentColor"/>Encerrar jogo</button>:<button className="primary session-restart" disabled={saving} onClick={onRestart}><Play size={15}/>Iniciar novamente</button>}</div></header>
    {diagnosis && <div role="alert" className="session-diagnosis"><strong>{diagnosis.text}</strong>
      {!running&&fix&&unityFixes[fix]&&<div className="session-fix">
        <div role="status">{applied?"Correção salva para este jogo. Clique em Iniciar novamente para testar. Para desfazer, escolha Padrão em Compatibilidade Unity.":unityFixes[fix]+" A mudança vale só para este jogo, a partir da próxima abertura."}
          {fixError&&<div role="alert">{fixError}</div>}
        </div>
        {!applied&&<button className="primary" disabled={saving} onClick={applyFix}><Wrench size={15}/>{saving?"Salvando…":"Aplicar uma possível correção"}</button>}
      </div>}
    </div>}
    <section className="terminal">
      <div className="terminal-head"><span>SFTranslator runtime</span><span>{testOnly?"Teste sem tradução":`${game.sourceLanguage.toUpperCase()} → ${game.targetLanguage.toUpperCase()}`}</span></div>
      <div className="terminal-output" ref={outputRef} onScroll={updateScrollFollow}>{lines.length?lines.map((line,index)=>line.kind==="unity-fix"?null:<p key={index} className={line.kind}><i>{line.kind==="error"?"!":line.kind==="system"?"›":"·"}</i>{line.text}</p>):<p className="system"><i>›</i>{testOnly?"Preparando abertura do jogo para teste, sem tradução…":"Aguardando saída do motor de tradução…"}</p>}</div>
      <footer><span>{testOnly?"Saída do jogo (sem tradução)":"Saída do tradutor"}</span><ReportFolder/></footer>
    </section>
  </div>;
}
export function EmptyPage({icon:Icon,title,text}:{icon:typeof Download;title:string;text:string}) { return <div className="page"><PageHeading title={title} text={text}/><section className="empty-card compact"><div className="panel-icon"><Icon size={24}/></div><h2>Nenhuma atividade por enquanto</h2><p>Esta área será ativada durante a migração dos fluxos de instalação.</p></section></div>; }
