import {ColorField} from "../components/ui/ColorField";
import {syncLogo} from "./logo";
import {RangeField} from "../components/ui/RangeField";
import {LogoPicker} from "./LogoPicker";
import { UiSelect } from "../components/ui/UiSelect";
import {ThemeGallery} from './ThemeGallery';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {StudioDialog as Dialog,type Panel} from './StudioDialog';
import {open} from '@tauri-apps/plugin-dialog';
import {invoke} from '@tauri-apps/api/core';
import {Shuffle,RotateCcw,Folder,Star,AlignCenter,Tags,ArrowLeftRight,Sparkles,X,Settings2,Palette,Mouse,Shapes,Plus,Trash2,Download,Upload,Minus,Square,ChevronRight} from 'lucide-react';
import type {AppSettings} from '../types';
import {applyTheme} from './applyTheme';
import {defaultAppearance} from './presets';
import {defaultVisual,normalizeVisual,appearanceVisual,customBackground,isLightBackground,type VisualSettings} from './visualSettings';
import {RgbThemeDialog} from './RgbThemeDialog';
import {baseThemeSettings} from './baseThemeSettings';
import {normalizeRgbProfiles,type RgbProfile,rgbSpeeds,type RgbConfig} from '../domain/rgbTheme';

import {WindowControlSymbols} from '../components/ui/WindowControlSymbols';
const controls=[['default','Padrão'],['rounded','Arredondado'],['outlined','Contornado'],['traffic','Semáforo'],['compact','Compacto'],['minimal','Minimalista'],['xbox','Xbox'],['playstation','PlayStation'],['nintendo','Nintendo'],['apple','Apple']] as const;
const layouts=[['left','Barra à esquerda'],['right','Barra à direita'],['top','Abas no topo'],['bottom','Abas no rodapé'],['titlebar','Ícones na titlebar']] as const;
const scrollbars=[['default','Padrão'],['thin','Fina'],['rounded','Arredondada'],['accent','Destaque'],['glow','Neon'],['hidden','Oculta']] as const;
const accentGradients=[['Fogo Sunset','#ff4500','#ff8c00'],['Cyberpunk','#ec4899','#8b5cf6'],['Oceano','#06b6d4','#3b82f6'],['Aurora','#10b981','#06b6d4'],['Pôr do sol','#f59e0b','#ec4899']] as const;
const swatches=['#06b6d4','#10b981','#f59e0b','#ef4444','#3b82f6','#8b5cf6','#ec4899','#f97316','#a3e635','#2dd4bf','#6366f1','#c084fc','#fb7185','#cbd5e1'];
function ThemeLivePreview({colors,gradient}:{colors:string[];gradient:string}) {
 const light=isLightBackground(colors);
 return <div className={`theme-live-scene ${light?'is-light':'is-dark'}`} style={{background:gradient}}><div className="scene-titlebar"><span>SFTranslator</span><i/><i/><i/></div><div className="scene-workspace"><nav aria-hidden="true"><i/><i/><i/><i/></nav><div className="scene-content"><strong>Seu espaço, suas cores</strong><span>Texto, superfícies e contraste em uma prévia real.</span><div className="scene-card"><span>Minha biblioteca</span><i/><i/></div><div className="scene-actions"><span>Cancelar</span><b>Aplicar tema</b></div></div></div></div>;
}
function MotionRow({inertia, value, update}: {
  inertia: boolean;
  value: VisualSettings;
  update: (patch: Partial<VisualSettings>) => void;
}) {
  const Icon = inertia ? Mouse : Sparkles;
  const label = inertia ? "Inércia na rolagem" : "Animações da interface";
  const checked = inertia ? value.inertia : value.motion;
  return <div className="motion-row">
    <span className="motion-symbol"><Icon size={18} aria-hidden="true"/></span>
    <div className="motion-copy">
      <strong>{label}</strong>
      {inertia && <small>Suaviza a rolagem do mouse com desaceleração gradual.</small>}
    </div>
    {inertia && <div className="motion-strength" role="group" aria-label="Força da inércia">
      {([["soft","Suave"],["strong","Forte"]] as const).map(([strength,name]) =>
        <button type="button" key={strength} disabled={!checked}
          aria-pressed={value.strength===strength} onClick={()=>update({strength})}>
          {name}
        </button>
      )}
    </div>}
    <button type="button" className={checked ? "switch on" : "switch"}
      aria-label={label} role="switch" aria-checked={checked}
      onClick={()=>update(inertia ? {inertia: !checked} : {motion: !checked})}><i/></button>
  </div>;
}
function Choices<T extends string>({label,value,items,onChange,preview}:{label:string;value:T;items:readonly(readonly[T,string])[];onChange:(v:T)=>void;preview?:(v:T)=>ReactNode}){return <fieldset><legend>{label}</legend><div className="visual-choices">{items.map(([id,name])=><button key={id} aria-pressed={value===id} onClick={()=>onChange(id)}>{preview?.(id)}<strong>{name}</strong></button>)}</div></fieldset>;}
function Colors({value,onChange,max=8,min=2}:{value:string[];onChange:(v:string[])=>void;max?:number;min?:number}){return <div className="visual-color-row"><div className="visual-color-strip" style={{background:`linear-gradient(90deg,${value.join(',')})`}}>{value.map((c,i)=><label key={i} style={{background:c}}><ColorField aria-label={`Cor ${i+1}`} value={c} onColor={hex=>onChange(value.map((x,j)=>j===i?hex:x))}/><button data-tip="Remover cor" aria-label={`Remover cor ${i+1}`} style={{visibility:value.length<=min?"hidden":undefined}} disabled={value.length<=min} onClick={()=>onChange(value.filter((_,j)=>j!==i))}><X size={10}/></button></label>)}</div><button disabled={value.length>=max} aria-label="Adicionar cor" onClick={()=>onChange([...value,'#8b5cf6'])}><Plus size={17}/></button></div>;}
function RgbEditor({value,onChange}:{value:RgbConfig;onChange:(v:RgbConfig)=>void}){return <><Colors value={value.colors} onChange={colors=>onChange({...value,colors})}/><label>Direção <output>{value.angle}°</output><RangeField min="0" max="360" step="15" value={value.angle} onChange={e=>onChange({...value,angle:+e.target.value})}/></label><Choices label="Velocidade do RGB" value={String(value.duration)} items={rgbSpeeds.map(x=>[String(x.duration),x.label] as const)} onChange={duration=>onChange({...value,duration:+duration})}/><div className="layout-toggle-row"><i className="motion-symbol"><ArrowLeftRight size={18}/></i><span><strong>Inverter sequência das cores</strong></span><button type="button" className={value.reverse?"switch on":"switch"} role="switch" aria-label="Inverter sequência das cores" aria-checked={value.reverse} onClick={()=>onChange({...value,reverse:!value.reverse})}><i/></button></div></>;}
export function AppearanceStudio({settings,onChange,onError,onSelectTheme}:{onSelectTheme:(id:AppSettings["theme"])=>void;settings:AppSettings;onChange:(s:AppSettings)=>void;onError:(s:string)=>void}){
 const value=appearanceVisual(settings.appearance),[panel,setPanel]=useState<Panel|null>(null),[draft,setDraft]=useState(value),[profile,setProfile]=useState(''),[fonts,setFonts]=useState<Array<{id:string;name:string}>>([]);
 const saved=useRef(settings);saved.current=settings;const openPanel=useRef(false);const [message,setMessage]=useState('');
 const current=panel?draft:value;
 const automatic=value.accent.mode==="base";
 const withVisual=(v:VisualSettings):AppSettings=>({...saved.current,appearance:{...saved.current.appearance,accent:null,visual:v}});
 const preview=(v:VisualSettings)=>{setDraft(v);void applyTheme(withVisual(v));window.dispatchEvent(new CustomEvent('sft-visual-preview',{detail:v}));};
 const [part,setPart]=useState(0);
 const show=(id:Panel,change?:Partial<VisualSettings>)=>{setPart(0);setDraft({...appearanceVisual(saved.current.appearance),...change});setPanel(id);openPanel.current=true;setMessage('');};
 const restore=()=>{void applyTheme(saved.current);window.dispatchEvent(new CustomEvent('sft-visual-preview',{detail:appearanceVisual(saved.current.appearance)}));};
 const cancel=()=>{restore();setPanel(null);openPanel.current=false;};
 useEffect(()=>{if(panel && panel!=="rgb" && panel!=="accentRgb")void applyTheme(withVisual(draft));},[panel]);
 useEffect(()=>()=>{if(openPanel.current){void applyTheme(saved.current);window.dispatchEvent(new CustomEvent('sft-visual-preview',{detail:appearanceVisual(saved.current.appearance)}));}},[]);
 const commit=(v:VisualSettings)=>{onChange(withVisual(v));window.dispatchEvent(new CustomEvent('sft-visual-preview',{detail:v}));};
 const update=(change:Partial<VisualSettings>)=>preview({...draft,...change});
 const kind:VisualSettings['profiles'][number]['kind']=panel==='rgb'?'rgb':panel==='accentRgb'?'accentRgb':panel==='border'?'border':'background';
 const rgbSettings=(config:RgbConfig,profiles?:RgbProfile[])=>{
   const target:"rgb"|"accentRgb"=panel==="rgb"?"rgb":"accentRgb";
   const visual:VisualSettings={...value,[target]:config};
   if(target==="accentRgb")visual.accent={...value.accent,mode:"rgb"};
   if(profiles)visual.profiles=[...value.profiles.filter(p=>p.kind!==target),...profiles.map(p=>({...p,kind:target}))];
   const next=withVisual(visual);
   return target==="rgb"?baseThemeSettings(next,"rgb-spectrum"):next;
 };
 const profileValue=kind==='background'?draft.background:kind==='border'?draft.border:kind==='rgb'?draft.rgb:draft.accentRgb;
 const saveProfile=()=>{const name=profile.trim();if(!name)return;
 if(draft.profiles.filter(p=>p.kind===kind&&p.name!==name).length>=12){setMessage('Limite de 12 perfis. Exclua um para salvar outro.');return;}update({profiles:[...draft.profiles.filter(p=>p.kind!==kind||p.name!==name),{name,kind,config:profileValue}]});setProfile('');setMessage('Perfil preparado. Clique em Aplicar para salvar.');};
 useEffect(()=>{
   if(panel!=="font"||!("__TAURI_INTERNALS__" in window))return;
   let active=true;
   invoke<Array<{id:string;name:string}>>("list_custom_fonts").then(list=>{if(active)setFonts(list)}).catch(error=>{if(active)onError(String(error))});
   return()=>{active=false};
 },[panel,onError]);
 const importFont=async()=>{try{const path=await open({filters:[{name:'Fonte',extensions:['ttf','otf']}],multiple:false});if(typeof path!=='string')return;const font=await invoke<{id:string;name:string}>('import_custom_font',{path});setFonts(list=>[...list.filter(item=>item.id!==font.id),font]);update({font:`custom:${font.id}`});}catch(e){onError(String(e));}};
 const importBackup=async()=>{try{const file=document.createElement('input');file.type='file';file.accept='.json';file.onchange=async()=>{try{const selected=file.files?.[0];if(!selected||selected.size>65536)throw Error('Escolha um backup de até 64 KB.');const data=JSON.parse(await selected.text());if(data.kind!=='sftranslator-appearance'||data.version!==1)throw Error('Backup de aparência incompatível.');show('background',normalizeVisual(data.visual));}catch(e){onError(String(e));}};file.click();}catch(e){onError(String(e));}};
 const resetAppearance=()=>{localStorage.removeItem('sftranslator_sidebar_width_v2');window.dispatchEvent(new Event('sft-reset-sidebar'));onChange({...settings,theme:'amber',appearance:{...defaultAppearance,visual:{...defaultVisual}}});};
 return <><div className="visual-categories">{([['layout','Layout','Navegação, formato e contorno',Shapes],['controls','Ícones e controles','Logo, ícones e botões da janela',Settings2],['motion','Movimento e rolagem','Animações, inércia e barra de rolagem',Mouse]] as const).map(([id,title,description,Icon])=><button key={id} onClick={()=>show(id)}><Icon size={20}/><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={15}/></button>)}</div>
 <ThemeGallery settings={settings} select={onSelectTheme} reset={resetAppearance} customize={()=>show('background')} classic={()=>show('classic',{skin:'classic98'})} rgb={()=>show('rgb')}/>
 <section className="settings-panel visual-accent"><div className="settings-panel-heading"><Palette size={18}/><h2>Cor de destaque</h2>
 <div className="accent-mode">
 <span data-active={!automatic}>Manual</span>
 <button type="button" className={automatic?"switch on":"switch"} role="switch" aria-label="Cor de destaque automática" aria-checked={automatic} onClick={()=>{
 const accent=value.accent;
 commit({...value,accent:accent.mode==="base"?{...accent,mode:accent.manualMode??"solid"}:{...accent,manualMode:accent.mode,mode:"base"}});
 }}><i/></button>
 <span data-active={automatic}>Automático</span>
 </div></div>{!automatic&&<div className="visual-swatches">{swatches.map(c=><button key={c} style={{background:c}} data-tip={c} aria-label={`Destaque ${c}`} aria-pressed={value.accent.mode==='solid'&&value.accent.colors[0]===c} onClick={()=>commit({...value,accent:{mode:'solid',colors:[c]}})}/>)}{accentGradients.map(([name,a,b])=><button key={name} style={{background:`linear-gradient(135deg,${a},${b})`}} data-tip={name} aria-label={name} aria-pressed={value.accent.mode==='gradient'&&value.accent.colors.join() === [a,b].join()} onClick={()=>commit({...value,accent:{mode:'gradient',colors:[a,b]}})}/>)}<button style={{background:`linear-gradient(${value.accentRgb.angle}deg,${value.accentRgb.colors.join(',')})`}} aria-label="Destaque RGB" data-tip="Destaque RGB" aria-pressed={value.accent.mode==="rgb"} onClick={()=>commit({...value,accent:{...value.accent,mode:'rgb'}})}/><button className="rgb-gear" data-tip="Configurar destaque RGB" aria-label="Configurar destaque RGB" onClick={()=>show('accentRgb')}><Settings2 size={15}/></button></div>}</section>
 <section className="settings-panel"><div className="visual-studio-top"><button onClick={()=>show('font')}>Fonte e escala</button><button onClick={()=>{const blob=new Blob([JSON.stringify({kind:'sftranslator-appearance',version:1,visual:value},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='sftranslator-aparencia.json';a.click();URL.revokeObjectURL(url);}}><Download size={15}/>Exportar aparência</button><button onClick={()=>void importBackup()}><Upload size={15}/>Importar aparência</button></div></section>
 {(panel==="rgb"||panel==="accentRgb")?<RgbThemeDialog
   panel={panel} title={panel==="rgb"?"Tema RGB":"Destaque RGB"}
   config={value[panel]} profiles={normalizeRgbProfiles(value.profiles.filter(p=>p.kind===panel))}
   onPreview={config=>void applyTheme(rgbSettings(config))}
   onCancelPreview={restore}
   onClose={()=>{setPanel(null);openPanel.current=false;}}
   onApply={(config,profiles)=>onChange(rgbSettings(config,profiles))}
 />:panel&&<Dialog panel={panel} title={{layout:'Layout',controls:'Ícones e controles',motion:'Movimento e rolagem',background:'Personalizar tema',rgb:'Espectro RGB',accentRgb:'Destaque RGB',border:'Layout',shape:'Layout',classic:'Clássico 98',font:'Fonte e escala'}[panel]} dirty={JSON.stringify(draft)!==JSON.stringify(value)} onCancel={cancel} onApply={()=>{commit(draft);setPanel(null);openPanel.current=false;}}
 tabs={panel==='controls'||panel==='motion'||['layout','shape','border'].includes(panel)?<nav className="studio-tabs" aria-label="Seções de personalização">
 {(panel==='controls'?['Logo','Ícones','Botões']:panel==='motion'?['Animações','Inércia','Barra de rolagem']:['Navegação','Formato','Contorno']).map((label,i)=>{
 const layout=panel!=='controls'&&panel!=='motion';
 const target=(['layout','shape','border'] as const)[i];
 return <button type="button" key={label} aria-pressed={layout?panel===target:part===i} onClick={()=>layout?setPanel(target):setPart(i)}>{label}</button>
 })}
 </nav>:null}>
 {panel==='layout'&&<><Choices label="Navegação" value={draft.layout} items={layouts} onChange={layout=>update({layout})} preview={id=><span className={`visual-layout-sample ${id}`}><i/><b/></span>}/><div className="layout-toggle-options"><div className="layout-toggle-row"><i className="motion-symbol"><AlignCenter size={18}/></i><span><strong>Centralizar ícones</strong><small>Centraliza os atalhos na barra lateral recolhida.</small></span><button type="button" role="switch" aria-label="Centralizar ícones na sidebar recolhida" aria-checked={draft.centerCompact} className={`switch ${draft.centerCompact?'on':''}`} onClick={()=>update({centerCompact:!draft.centerCompact})}><i/></button></div><div className={`layout-toggle-row ${!['top','bottom'].includes(draft.layout)?'is-disabled':''}`}><i className="motion-symbol"><Tags size={18}/></i><span><strong>Mostrar nomes nas abas</strong><small>Disponível apenas nos layouts de topo e rodapé.</small></span><button type="button" role="switch" aria-label="Mostrar nomes nas abas do topo e rodapé" aria-checked={draft.labels} disabled={!['top','bottom'].includes(draft.layout)} className={`switch ${draft.labels?'on':''}`} onClick={()=>update({labels:!draft.labels})}><i/></button></div></div></>}
 {panel==='controls'&&part===0&&<LogoPicker value={draft} onChange={logo=>{
   const next={...draft,logo};
   setDraft(next);
   syncLogo(next,true);
 }}/>}
 {panel==='controls'&&part===1&&<Choices label="Estilo dos ícones" value={draft.icons} items={[['normal','Normal'],['solid','Sólido']]} onChange={icons=>update({icons})} preview={id=><span className="icon-style-samples" aria-hidden="true">{[Folder,Star,Mouse].map((Icon,index)=><Icon key={index} size={21} fill={id==="solid"?"currentColor":"none"}/>)}</span>}/>}
 {panel==='controls'&&part===2&&<Choices label="Botões da janela" value={draft.controls} items={controls} onChange={controls=>update({controls})} preview={id=><span className={`window-controls-sample ${id}`}>{([0,1,2] as const).map(i=><i key={i}>{['xbox','playstation','nintendo'].includes(id)?<WindowControlSymbols index={i}/>:id==='apple'?null:i===0?<Minus size={14}/>:i===1?<Square size={12}/>:<X size={14}/>}</i>)}</span>}/>}
 {panel==='motion'&&part<2&&<MotionRow inertia={part===1} value={draft} update={update}/>}
 {panel==='motion'&&part===2&&<><Choices label="Barra de rolagem" value={draft.scrollbar} items={scrollbars} onChange={scrollbar=>update({scrollbar})} preview={id=><span className={`visual-scroll-sample ${id}`}><i/></span>}/></>}
 {panel==='background'&&<><ThemeLivePreview colors={draft.background.colors} gradient={customBackground(draft.background)}/>
 <fieldset><legend>Cores do fundo <small>{draft.background.colors.length}/4</small></legend><Colors min={1} max={4} value={draft.background.colors} onChange={colors=>update({skin:'modern',background:{...draft.background,enabled:true,rgb:false,colors}})}/></fieldset><Choices label="Formato do fundo" value={draft.background.type} items={[['linear','Linear'],['radial','Radial']]} onChange={type=>update({background:{...draft.background,enabled:true,type}})}/><div className="studio-sliders"><label className="studio-slider">Direção <output>{draft.background.angle}°</output><RangeField min="0" max="360" step="15" disabled={draft.background.type==="radial"} value={draft.background.angle} onChange={e=>update({background:{...draft.background,enabled:true,angle:+e.target.value}})}/></label><label className="studio-slider">Intensidade <output>{draft.background.intensity}%</output><RangeField min="10" max="100" value={draft.background.intensity} onChange={e=>update({background:{...draft.background,enabled:true,intensity:+e.target.value}})}/></label></div><div className="studio-actions"><button className="studio-action" onClick={()=>update({background:{...draft.background,enabled:true,colors:[`#${Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0')}`, '#161a1e']}})}><Shuffle size={15}/>Surpreenda-me</button><button className="studio-action" onClick={()=>update({background:defaultVisual.background})}><RotateCcw size={15}/>Redefinir fundo</button></div></>}
 {panel==='shape'&&<><Choices label="Formato" value={draft.border.shape} items={[['theme','Seguir o tema'],['rounded','Arredondado'],['square','Reto'],['cut','Cantos recortados'],['diagonal','Diagonal'],['bottom-cut','Recorte inferior']]} onChange={shape=>update({border:{...draft.border,shape}})} preview={id=><span className={`visual-shape-sample ${id}`}/>}/>{draft.border.shape==='rounded'&&<label>Arredondamento {draft.border.radius}px<RangeField min="0" max="28" value={draft.border.radius} onChange={e=>update({border:{...draft.border,radius:+e.target.value}})}/></label>}</>}
 {panel==='border'&&<><Choices label="Efeito" value={draft.border.effect} items={[['off','Sem contorno'],['solid','Sólido'],['neon','Neon'],['rgb','RGB']]} onChange={effect=>update({border:{...draft.border,effect}})} preview={id=><span className={`visual-outline-sample ${id}`}/>}/>{draft.border.effect!=='off'&&<><label>Espessura {draft.border.width}px<RangeField min="1" max="6" value={draft.border.width} onChange={e=>update({border:{...draft.border,width:+e.target.value}})}/></label>{draft.border.effect==='rgb'?<RgbEditor value={draft.border.rgb} onChange={rgb=>update({border:{...draft.border,rgb}})}/>:<label>Cor do contorno<ColorField value={draft.border.color} onColor={color=>update({border:{...draft.border,color}})}/></label>}{draft.border.effect==='neon'&&<label>Brilho {draft.border.glow}px<RangeField min="0" max="24" value={draft.border.glow} onChange={e=>update({border:{...draft.border,glow:+e.target.value}})}/></label>}</>}</>}
 {panel==='classic'&&<><div className="visual-classic-sample large"><i>SFTranslator — Clássico 98</i><b>Traduza com um visual de outra época.</b><em/></div><Choices label="Estilo da interface" value={draft.skin} items={[['modern','Minha aparência anterior'],['classic98','Clássico 98']]} onChange={skin=>update({skin})}/><p>O tema preserva suas configurações anteriores de cores, controles e fonte.</p></>}
 {panel==='font'&&<>
 <div className="font-preview"><b>Aa</b><div><strong>Prévia da fonte</strong><span>Tradução em português · 0123456789</span></div></div>
 <div className="studio-block"><strong>Fonte</strong><UiSelect ariaLabel="Fonte" value={draft.font} onChange={font=>update({font})} options={[...[['system','Padrão do aplicativo'],['segoe','Segoe UI'],['tahoma','Tahoma'],['arial','Arial'],['verdana','Verdana'],['trebuchet','Trebuchet MS'],['georgia','Georgia'],['rajdhani','Rajdhani'],['mono','Monoespaçada']].map(([value,label])=>({value,label})),...(draft.font.startsWith('custom:')&&!fonts.some(f=>`custom:${f.id}`===draft.font)?[{value:draft.font,label:"Fonte importada"}]:[]),...fonts.map(f=>({value:`custom:${f.id}`,label:f.name}))]}/></div>
 <div className="layout-toggle-row"><span><strong>Fonte local</strong><small>TTF ou OTF de até 10 MB.</small></span><button type="button" className="studio-action" onClick={()=>void importFont()}><Upload size={15}/>Importar fonte</button></div>
 <label className="studio-slider">Escala <output>{Math.round(draft.scale*100)}%</output><RangeField min=".8" max="1.5" step=".05" value={draft.scale} onChange={e=>update({scale:+e.target.value})}/></label></>}
 {['background','border'].includes(panel)&&<fieldset><legend>Meus perfis</legend><div className="visual-profile-save"><input aria-label="Nome do perfil" placeholder="Nome do perfil" maxLength={32} value={profile} onChange={e=>setProfile(e.target.value)}/><button disabled={!profile.trim()} onClick={saveProfile}>Salvar perfil</button></div>{draft.profiles.filter(p=>p.kind===kind).map(p=><div className="visual-profile" key={p.name}><button onClick={()=>{const v=normalizeVisual({...draft,[kind]:p.config});preview(v);}}>{p.name}</button><button aria-label={`Excluir perfil ${p.name}`} onClick={()=>update({profiles:draft.profiles.filter(x=>x!==p)})}><Trash2 size={14}/></button></div>)}</fieldset>}
 {message&&<p role="status">{message}</p>}
 </Dialog>}</>;
}
