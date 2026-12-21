import {useEffect,useState} from 'react';
import {FileText} from 'lucide-react';
import {X,ChevronRight} from './icons';
const files=import.meta.glob('../../docs/release-notes/*.txt',{query:'?raw',import:'default',eager:true}) as Record<string,string>;
export const releaseHistory=Object.entries(files).map(([path,text])=>({version:path.split('/').pop()!.replace('.txt',''),text})).sort((a,b)=>{const x=a.version.split('.').map(Number),y=b.version.split('.').map(Number);return y[0]-x[0]||y[1]-x[1]||y[2]-x[2];});
const preference='sftranslator-show-release-notes';
function enabled(){try{return localStorage.getItem(preference)!=='false';}catch{return true;}}
function show(version:string){window.dispatchEvent(new CustomEvent('sft-open-release-notes',{detail:version}));}
export function ReleaseNotesSettings({version}:{version:string}) {
 const [checked,setChecked]=useState(enabled);
 return <div className="release-settings"><label className="release-preference"><span><b>Mostrar notas após atualizar</b><small>Exibir as mudanças uma vez por versão instalada.</small></span><input type="checkbox" checked={checked} onChange={e=>{setChecked(e.target.checked);localStorage.setItem(preference,String(e.target.checked));window.dispatchEvent(new Event('sft-release-preference'));}}/></label><button className="secondary" onClick={()=>show(version)}>Ver notas da versão</button><h3>Histórico de atualizações</h3><p>Escolha uma versão para consultar suas mudanças.</p><div className="release-history">{releaseHistory.map(item=><button key={item.version} onClick={()=>show(item.version)}><span>Versão {item.version}</span><ChevronRight size={16}/></button>)}</div></div>;
}
export function ReleaseNotes({version}:{version:string}) {
 const [selected,setSelected]=useState<string|null>(null),[checked,setChecked]=useState(enabled);
 useEffect(()=>{const open=(event:Event)=>{setSelected((event as CustomEvent<string>).detail);setChecked(enabled());};const update=()=>setChecked(enabled());window.addEventListener('sft-open-release-notes',open);window.addEventListener('sft-release-preference',update);try{if(enabled()&&localStorage.getItem('sftranslator-release-seen')!==version&&releaseHistory.some(item=>item.version===version))setSelected(version);}catch{}return()=>{window.removeEventListener('sft-open-release-notes',open);window.removeEventListener('sft-release-preference',update);};},[version]);
 const close=()=>{setSelected(null);try{localStorage.setItem('sftranslator-release-seen',version);}catch{}};
 useEffect(()=>{if(!selected)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[selected,version]);
 if(!selected)return null;
 const notes=releaseHistory.find(item=>item.version===selected);
 return <div className="modal-backdrop release-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close();}}><section className="release-notes-modal" role="dialog" aria-modal="true" aria-labelledby="release-title"><header><span className="editor-heading-icon"><FileText size={22}/></span><div><h2 id="release-title">Notas da atualização</h2><p>Versão {selected}</p></div><button aria-label="Fechar notas da atualização" onClick={close} autoFocus><X size={19}/></button></header><div className="release-notes-body">{(notes?.text??'Notas desta versão ainda não disponíveis.').split(/\r?\n/).filter((line,i)=>i!==0||!line.startsWith('SFTranslator')).map((line,i)=>!line.trim()?null:line.startsWith('- ')?<p className="release-note-item" key={i}>{line.slice(2)}</p>:<h3 key={i}>{line}</h3>)}</div><footer><label><input type="checkbox" checked={checked} onChange={e=>{setChecked(e.target.checked);localStorage.setItem(preference,String(e.target.checked));window.dispatchEvent(new Event('sft-release-preference'));}}/>Mostrar notas após atualizar</label><button className="primary" onClick={close}>Entendi</button></footer></section></div>;
}
