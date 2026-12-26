import { showNotice } from "../components/ui/AppNotice";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Download, Play, Square, Wrench, X } from "../components/icons";
import type { EngineHealth, Game, SessionLine } from "../types";
import { EngineCard, UpcomingEngineCard } from "../components/EngineCard";
import { PageHeading } from "../components/Common";
import { isTestOnlyGame } from "../engines";

function ReportFolder() {
  return <button className="secondary" onClick={()=>void invoke("open_storage_folder",{kind:"reports"}).catch(()=>showNotice({kind:"warning",title:"Pasta de relatórios indisponível",message:"Não foi possível abrir a pasta de relatórios. Verifique se a pasta existe e se você tem permissão para acessá-la."}))}>Relatórios de falha</button>;
}

export function Diagnostics({ health }: { health: EngineHealth[] }) {
  return <div className="page diagnostics-page"><PageHeading title="Diagnósticos" text="Verifique os motores e os componentes instalados." action={<ReportFolder/>}/><section className="diagnostic-grid">
    {health.map(h=><EngineCard key={h.engine} health={h}/>)}
    <UpcomingEngineCard/>
    <UpcomingEngineCard/>
  </section></div>;
}
const unityFixes:Record<string,string>={
  scene:"Desativa a varredura de texturas do XUnity na troca de cena e mantém a tradução de texto.",
  reduced:"Reduz as interceptações do XUnity. Alguns textos podem ficar sem tradução.",
  minimal:"Desativa também o TextMesh Pro. Textos que usam esse componente ficarão sem tradução."
};

export function SessionPage({game,lines,running,onRestart,onStop,onFixApplied,dismissedDiagnosis,onDismissDiagnosis}:{dismissedDiagnosis?:SessionLine;onDismissDiagnosis?:(line?:SessionLine)=>void;onFixApplied:(game:Game)=>void;game:Game;lines:SessionLine[];running:boolean;onRestart:()=>void;onStop:()=>void}) {
  const testOnly=isTestOnlyGame(game);
  const [filter,filterBy]=useState("");
  const shown=lines.filter(l=>l.text.toLowerCase().includes(filter.trim().toLowerCase()));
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
  const diagnosis=[...lines].reverse().find(line=>line.kind==="diagnosis");
  const hidden=diagnosis && diagnosis===dismissedDiagnosis;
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
    {diagnosis && !hidden && <div role="alert" className="session-diagnosis">
      <div className="diagnosis-heading"><strong>{diagnosis.text}</strong>
        {onDismissDiagnosis && <button type="button" aria-label="Fechar aviso" data-tip="Fechar aviso" onClick={()=>onDismissDiagnosis(diagnosis)}><X size={16}/></button>}
      </div>
      {!running&&fix&&unityFixes[fix]&&<div className="session-fix">
        <div role="status">{applied?"Correção salva para este jogo. Clique em Iniciar novamente para testar. Para desfazer, escolha Padrão em Compatibilidade Unity.":unityFixes[fix]+" A mudança vale só para este jogo, a partir da próxima abertura."}
          {fixError&&<div role="alert">{fixError}</div>}
        </div>
        {!applied&&<button className="primary" disabled={saving} onClick={applyFix}><Wrench size={15}/>{saving?"Salvando…":"Aplicar uma possível correção"}</button>}
      </div>}
    </div>}
    <section className="terminal">
      <div className="terminal-head"><span className="session-engine"><i className={running?"session-dot live":"session-dot"}/>{game.engine} {game.runtime}</span><input type="search" aria-label="Filtrar console" placeholder="Buscar no console…" value={filter} onChange={e=>filterBy(e.target.value)}/><span>{testOnly?"Teste sem tradução":`${game.sourceLanguage.toUpperCase()} → ${game.targetLanguage.toUpperCase()}`}</span>
      {running?<button className="stop-action session-stop" onClick={onStop}><Square size={12} fill="currentColor"/>Encerrar jogo</button>:<button className="primary session-restart" disabled={saving} onClick={onRestart}><Play size={15}/>Reiniciar</button>}</div>
      <div className="terminal-output" ref={outputRef} onScroll={updateScrollFollow}>{lines.length&&!shown.length?<p>Nenhuma linha encontrada.</p>:lines.length?shown.map((line,index)=>line.kind==="unity-fix"?null:<p key={index} className={line.text.startsWith("[TRAD]")?"translation":line.kind}><time>{line.time}</time><i>{line.kind==="error"?"!":line.kind==="system"?"›":"·"}</i>{line.text}</p>):<p className="system"><i>›</i>{testOnly?"Preparando abertura do jogo para teste, sem tradução…":"Aguardando saída do motor de tradução…"}</p>}</div>
      <footer><span>{running?"Em execução":"Encerrado"} · {shown.length} {shown.length===1?"linha":"linhas"}</span>{hidden && <button type="button" className="secondary" onClick={()=>onDismissDiagnosis?.()}>Ver aviso</button>}<ReportFolder/></footer>
    </section>
  </div>;
}
export function EmptyPage({icon:Icon,title,text}:{icon:typeof Download;title:string;text:string}) { return <div className="page"><PageHeading title={title} text={text}/><section className="empty-card compact"><div className="panel-icon"><Icon size={24}/></div><h2>Nenhuma atividade por enquanto</h2><p>Inicie um jogo para acompanhar a atividade.</p></section></div>; }
