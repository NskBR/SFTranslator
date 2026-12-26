import { RemoveGameButton } from "../components/RemoveGameButton";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Gamepad2, Languages } from "../components/icons";
import type { Game, TranslationModel } from "../types";
import { LanguageFlag, UiSelect } from "../components/LanguageControls";
import { enginePresentation, isTestOnlyGame } from "../engines";

const rpgMakerFamilies = ["95", "2000/2003", "XP", "VX", "VX Ace", "MV", "MZ", "Unite Mono", "Unite IL2CPP"];

export function GameDetails({ game, models, experimentalEnabled, onBack, onRemove, onSave, onOpenCache, onClearCache }: { game: Game; models:TranslationModel[]; experimentalEnabled:boolean; onBack:()=>void; onRemove:()=>void; onSave:(game:Game,source:string,target:string,flowMode:"direct"|"chain",intermediate?:string,rpgMakerFamily?:string,unityCompat?:string)=>Promise<void>; onOpenCache:()=>void; onClearCache:()=>void }) {
  const [unityCompat,setUnityCompat]=useState(game.unityCompat==="auto"?"standard":game.unityCompat||"standard");
  const [rpgMakerFamily,setRpgMakerFamily]=useState(rpgMakerFamilies.includes(game.runtime||"")?game.runtime||"":"");
  const development=isTestOnlyGame({...game,runtime:rpgMakerFamily||game.runtime});
  const experimentalOcr=game.engine==="RPG Maker"&&["95","2000/2003","XP","VX","VX Ace"].includes(rpgMakerFamily);
  const sources=useMemo(()=>Array.from(new Map(models.map(model=>[model.fromCode,{code:model.fromCode,name:model.fromName}])).values()).sort((a,b)=>a.name.localeCompare(b.name)),[models]);
  const preferredSource=game.sourceLanguage||game.detectedLanguage||sources[0]?.code||"";
  const [source,setSource]=useState(sources.some(item=>item.code===preferredSource)?preferredSource:(game.detectedLanguage||sources[0]?.code||""));
  const [flowMode,setFlowMode]=useState<"direct"|"chain">(game.flowMode||"direct");
  const directDestinations=useMemo(()=>models.filter(model=>model.fromCode===source).sort((a,b)=>a.toName.localeCompare(b.toName)),[models,source]);
  const chainDestinations=useMemo(()=>models.filter(model=>model.fromCode==="en"&&model.toCode!=="en"&&models.some(first=>first.fromCode===source&&first.toCode==="en")).sort((a,b)=>a.toName.localeCompare(b.toName)),[models,source]);
  const destinations=flowMode==="chain"?chainDestinations:directDestinations;
  const preferredTarget=destinations.find(model=>model.installed&&model.toCode==="pb")?.toCode||destinations.find(model=>model.installed)?.toCode||destinations[0]?.toCode||"";
  const [target,setTarget]=useState(game.targetLanguage||preferredTarget);
  const [saving,setSaving]=useState(false);
  const [details,setDetails]=useState(false);
  const installedModels=useMemo(()=>models.filter(model=>model.installed).sort((a,b)=>`${a.fromName}${a.toName}`.localeCompare(`${b.fromName}${b.toName}`)),[models]);
  useEffect(()=>{const next=game.sourceLanguage||game.detectedLanguage||sources[0]?.code||"";setSource(sources.some(item=>item.code===next)?next:(game.detectedLanguage||sources[0]?.code||""));setTarget(game.targetLanguage||"");setFlowMode(game.flowMode||"direct");setRpgMakerFamily(rpgMakerFamilies.includes(game.runtime||"")?game.runtime||"":"");},[game.id]);
  useEffect(()=>{if(!destinations.some(model=>model.toCode===target))setTarget(preferredTarget);},[source,models,flowMode]);
  const selectedModel=models.find(model=>model.fromCode===source&&model.toCode===target);
  const chainModels=[models.find(model=>model.fromCode===source&&model.toCode==="en"),models.find(model=>model.fromCode==="en"&&model.toCode===target)];
  const requiredModels=flowMode==="chain"?chainModels:[selectedModel];
  const flowReady=requiredModels.length>0&&requiredModels.every(Boolean);
  const installed=flowReady&&requiredModels.every(model=>model?.installed);
  const save=async()=>{if(!flowReady||game.engine==="RPG Maker"&&!rpgMakerFamily)return;setSaving(true);try{await onSave(game,source,target,flowMode,flowMode==="chain"?"en":undefined,rpgMakerFamily||undefined,unityCompat);}finally{setSaving(false);}};
  const detected=game.detectedLanguage?.toUpperCase();
  const canChain=experimentalEnabled||game.flowMode==="chain";
  return <div className="page game-config-page simple-config">
    <header className="config-bar">
      <button className="secondary" aria-label="Voltar à biblioteca" onClick={onBack}><ChevronLeft size={16}/></button>
      {game.iconData?<img src={game.iconData} alt=""/>:<Gamepad2 size={28}/>}
      <div><h1 data-tip={game.name}>{game.name}</h1><small>{[game.engine,game.runtime,game.architecture].filter(Boolean).join(" · ")}</small></div>
      <button className="primary" disabled={!flowReady||saving||game.engine==="RPG Maker"&&!rpgMakerFamily} onClick={save}>
        {saving?"Salvando…":development?"Salvar para testes":"Salvar configuração"}</button>
    </header>
    <div className="compact-switch" role="group" aria-label="Configuração do jogo">
      <button aria-pressed={!details} onClick={()=>setDetails(false)}>Tradução</button>
      <button aria-pressed={details} onClick={()=>setDetails(true)}>Detalhes</button>
    </div>
    {details?<section className="config-sheet">
      <div className="config-info"><small>Executável</small><code>{game.executablePath}</code></div>
      <div className="config-info"><small>Integração</small>{game.integrationStatus||"Será verificada ao iniciar"}</div>
      {game.engine==="Unity"&&game.runtime==="IL2CPP"&&<label className="rpg-family-select">Compatibilidade Unity
        <UiSelect ariaLabel="Compatibilidade do Unity" value={unityCompat} onChange={setUnityCompat} searchable={false}
          options={[{value:"standard",label:"Padrão"},{value:"scene",label:"Correção de troca de cena"},
            {value:"reduced",label:"Reduzida · mantém TextMesh Pro"},{value:"minimal",label:"Mínima · sem TextMesh Pro"}]}/><small>{unityCompat==="standard"?"Possíveis correções serão sugeridas no Console.":unityCompat==="scene"?"Para IL2CPP 108 e XUnity 5.6.1. Desativa a varredura de texturas ao mudar de cena.":unityCompat==="minimal"?"Textos do TextMesh Pro ficarão sem tradução.":"Aplicado somente a este jogo."}</small>
      </label>}
      {!development&&<div className="config-actions"><b>Cache de tradução</b><button className="secondary" onClick={onOpenCache}>Abrir</button><button className="secondary" onClick={onClearCache}>Limpar</button></div>}
      <div className="config-actions"><small>Os arquivos do jogo serão preservados.</small><RemoveGameButton name={game.name} onConfirm={onRemove}/></div>
    </section>:<section className="config-sheet">
      {game.engine==="RPG Maker"&&<label>Versão RPG Maker {game.suggestedRpgMakerFamily&&<small> · Recomendada: {game.suggestedRpgMakerFamily}</small>}
        <UiSelect value={rpgMakerFamily} options={rpgMakerFamilies.map(family=>({value:family,label:family}))} onChange={setRpgMakerFamily} ariaLabel="Versão RPG Maker"/>
      </label>}
      {experimentalOcr&&<small>OCR local · requer o idioma instalado no Windows.</small>}
      {canChain&&<div className="compact-switch" role="group" aria-label="Modo de tradução">
        <button aria-pressed={flowMode==="direct"} onClick={()=>setFlowMode("direct")}>Direto</button>
        <button aria-pressed={flowMode==="chain"} onClick={()=>setFlowMode("chain")}>Via inglês · experimental</button>
      </div>}
      <div className="config-languages">
        <label>Idioma original {detected&&<small> · Detectado: {detected}{game.languageConfidence?" ("+Math.round(game.languageConfidence*100)+"%)":""}</small>}
          <UiSelect value={source} options={sources.map(item=>({value:item.code,label:item.name}))} onChange={setSource} ariaLabel="Idioma original"/></label>
        <ChevronRight size={16}/>
        <label>Destino<UiSelect value={target} options={destinations.map(model=>({value:model.toCode,label:model.toName}))} onChange={setTarget} ariaLabel="Destino"/></label>
      </div>
      {installedModels.length>0&&flowMode==="direct"&&<div className="quick-pairs"><small>Instalados</small>
        {installedModels.map(m=><button key={m.id} aria-label={m.fromName+" para "+m.toName} aria-pressed={m.fromCode===source&&m.toCode===target} onClick={()=>{setSource(m.fromCode);setTarget(m.toCode);}}>
          <LanguageFlag code={m.fromCode} name={m.fromName}/><ChevronRight size={12}/><LanguageFlag code={m.toCode} name={m.toName}/>
        </button>)}
      </div>}
      <div className="config-status" role="status">
        <span>{[source,...(flowMode==="chain"?["en"]:[]),target].map(code=>code.toUpperCase()||"—").join(" → ")}</span>
        <b className={installed&&!development?"ready":""}>{development?"Teste sem tradução":!flowReady?"Fluxo indisponível":installed?"Pronto para usar":"Download ao salvar"}</b>
      </div>
    </section>}
  </div>;
}

export function Wizard({ existingGame: game, models, experimentalEnabled, onSave }: { existingGame?:Game; models:TranslationModel[]; experimentalEnabled:boolean; onSave:(game:Game,source:string,target:string,flowMode:"direct"|"chain",intermediate?:string,rpgMakerFamily?:string)=>void }) {
  const [rpgMakerFamily,setRpgMakerFamily]=useState(rpgMakerFamilies.includes(game?.runtime||"")?game?.runtime||"":"");
  const development=Boolean(game&&isTestOnlyGame({...game,runtime:rpgMakerFamily||game.runtime}));
  const experimentalJs=game?.engine==="RPG Maker"&&["MV","MZ","Unite Mono","Unite IL2CPP"].includes(rpgMakerFamily);
  const experimentalOcr=game?.engine==="RPG Maker"&&["95","2000/2003","XP","VX","VX Ace"].includes(rpgMakerFamily);
  const sources=useMemo(()=>Array.from(new Map(models.map(model=>[model.fromCode,{code:model.fromCode,name:model.fromName}])).values()).sort((a,b)=>a.name.localeCompare(b.name)),[models]);
  const installedModels=useMemo(()=>models.filter(model=>model.installed).sort((a,b)=>`${a.fromName}${a.toName}`.localeCompare(`${b.fromName}${b.toName}`)),[models]);
  const detected=game?.detectedLanguage || game?.sourceLanguage || "";
  const initialSource=sources.some(item=>item.code===detected)?detected:(sources[0]?.code||"");
  const [source,setSource]=useState(initialSource);
  const [flowMode,setFlowMode]=useState<"direct"|"chain">("direct");
  const directDestinations=useMemo(()=>models.filter(model=>model.fromCode===source).sort((a,b)=>a.toName.localeCompare(b.toName)),[models,source]);
  const chainDestinations=useMemo(()=>models.filter(model=>model.fromCode==="en"&&model.toCode!=="en"&&models.some(first=>first.fromCode===source&&first.toCode==="en")).sort((a,b)=>a.toName.localeCompare(b.toName)),[models,source]);
  const destinations=flowMode==="chain"?chainDestinations:directDestinations;
  const preferredTarget=destinations.find(model=>model.installed&&model.toCode==="pb")?.toCode||destinations.find(model=>model.installed)?.toCode||destinations[0]?.toCode||"";
  const [target,setTarget]=useState(game?.targetLanguage || preferredTarget);
  useEffect(()=>{if(!destinations.some(model=>model.toCode===target))setTarget(preferredTarget);},[source,models,flowMode]);
  const selectedModel=models.find(model=>model.fromCode===source&&model.toCode===target);
  const chainModels=[models.find(model=>model.fromCode===source&&model.toCode==="en"),models.find(model=>model.fromCode==="en"&&model.toCode===target)];
  const requiredModels=flowMode==="chain"?chainModels:[selectedModel];
  const flowReady=requiredModels.length>0&&requiredModels.every(Boolean);
  const installed=flowReady&&requiredModels.every(model=>model?.installed);
  if (!game) return null;
  return <div className="page wizard-page"><section className="wizard-card wizard-card-fit">
    <div className="step done"><b>1</b><span>Jogo identificado</span></div>
    <div className="step active"><b>2</b><span>Escolher fluxo</span></div>
    <div className="step"><b>3</b><span>{development?"Abrir para teste":"Instalar ao iniciar"}</span></div>
    <div className={`wizard-analysis ${game.engine==="RPG Maker"?"rpg-wizard":""}`}>
      <div className="analysis-head"><div className={`game-cover ${enginePresentation(game.engine).coverClass}`}>{game.iconData?<img src={game.iconData} alt=""/>:<Gamepad2/>}</div><div><span className="pill neutral">{game.engine}</span><h2>{game.name}</h2><p>{game.runtime} · {game.architecture} · {game.integrationStatus}</p></div></div>
      {game.engine==="RPG Maker"&&<label className="rpg-family-select">Versão RPG Maker<small className="rpg-family-recommendation">{game.suggestedRpgMakerFamily?<>Recomendação pela estrutura do jogo: <b>{game.suggestedRpgMakerFamily}</b>. Confirme no seletor.</>:"Versão não identificada pelos arquivos. Escolha manualmente."}</small><UiSelect value={rpgMakerFamily} options={rpgMakerFamilies.map(family=>({value:family,label:family}))} onChange={setRpgMakerFamily} ariaLabel="Versão RPG Maker"/></label>}
      <div className="confidence"><Languages size={20}/><div><b>{game.languageConfidence?`Idioma detectado: ${(game.detectedLanguage||"?").toUpperCase()}`:"Idioma não detectado"}</b><span>Confiabilidade da análise</span></div><strong>{Math.round((game.languageConfidence||0)*100)}%</strong></div>
      {development&&<p className="engine-development-note">Teste inicial do {game.engine}: os idiomas podem ser configurados, mas a tradução ainda não está integrada. Ao iniciar, o jogo abrirá sem hook.</p>}
      {experimentalJs&&<p className="engine-development-note">{rpgMakerFamily.startsWith("Unite")?"Tradução Unite: ao abrir, BepInEx/XUnity será instalado conforme Mono ou IL2CPP e usará o servidor Argos local. Textos desenhados em imagens ainda não são traduzidos.":`Tradução ${rpgMakerFamily}: ao abrir o jogo, o plugin traduz diálogos, escolhas, nomes de mapas e termos de menu em texto. Rótulos gravados em imagens ainda não são traduzidos.`}</p>}
      {experimentalOcr&&<p className="engine-development-note">OCR local experimental: ao abrir, o aplicativo tentará reconhecer o texto visível e sobrepor a tradução. Não instala arquivos no jogo. O idioma de origem precisa de reconhecimento OCR no Windows; alguns modos de tela cheia e fontes personalizadas podem não funcionar.</p>}
      <div className="flow-mode-picker"><button type="button" className={flowMode==="direct"?"selected":""} onClick={()=>setFlowMode("direct")}><b>1 → 2</b><span>Fluxo padrão</span></button>{experimentalEnabled&&<button type="button" className={flowMode==="chain"?"selected":""} onClick={()=>setFlowMode("chain")}><b>1 → EN → 2</b><span>Experimental · duas etapas</span></button>}</div>
      {flowMode==="chain"&&<p className="chain-note">{development?`Fluxo de teste: ${source.toUpperCase()} → EN → ${target.toUpperCase()}. A tradução ainda não está integrada.`:`Traduz por ${source.toUpperCase()} → EN → ${target.toUpperCase()} na mesma instância local. A primeira tradução pode levar mais tempo.`}</p>}
      <div className="form-row"><label>Idioma original<UiSelect value={source} options={sources.map(item=>({value:item.code,label:item.name}))} onChange={setSource} ariaLabel="Idioma original"/></label><label>Fluxos disponíveis a partir de {sources.find(item=>item.code===source)?.name||source}<UiSelect value={target} options={destinations.map(model=>({value:model.toCode,label:model.toName}))} onChange={setTarget} ariaLabel="Destino disponível"/></label></div>
      {installedModels.length>0&&<div className="installed-flow-picker"><div><b>Modelos já instalados</b><span>Selecione um par para preencher os dois idiomas.</span></div><div className="installed-flow-list">{installedModels.map(model=><button key={model.id} className={source===model.fromCode&&target===model.toCode?"selected":""} onClick={()=>{setSource(model.fromCode);setTarget(model.toCode);}}><span>{model.fromCode.toUpperCase()}</span><ChevronRight size={12}/><span>{model.toCode.toUpperCase()}</span><small className="flow-flags" aria-label={`${model.fromName} para ${model.toName}`}><LanguageFlag code={model.fromCode} name={model.fromName}/><ChevronRight size={10}/><LanguageFlag code={model.toCode} name={model.toName}/></small></button>)}</div></div>}
      <div className="flow-result"><span>{flowMode==="chain"?`${source.toUpperCase()} → EN → ${target.toUpperCase()}`:`${source.toUpperCase()} → ${target.toUpperCase()}`}</span><b>{development?"Configuração para teste":installed?"Modelos instalados":flowReady?"Disponível para baixar":"Fluxo indisponível"}</b></div>
      <button className="primary wizard-next" disabled={!flowReady||game.engine==="RPG Maker"&&!rpgMakerFamily} onClick={()=>flowReady&&onSave(game,source,target,flowMode,flowMode==="chain"?"en":undefined,rpgMakerFamily||undefined)}>{development?"Salvar para testes":"Salvar e continuar"}<ChevronRight size={16}/></button>
    </div>
  </section></div>;
}
