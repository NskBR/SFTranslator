import {invoke} from '@tauri-apps/api/core';
import {getCurrentWebview} from '@tauri-apps/api/webview';
import {rgbFrame} from '../domain/rgbTheme';
import {normalizeVisual,customBackground} from './visualSettings';
let frame=0,revision=0,lastScale=0,lastBrand:boolean|undefined;
const fonts:Record<string,string>={system:'"Segoe UI",sans-serif',segoe:'"Segoe UI",sans-serif',tahoma:'Tahoma,sans-serif',arial:'Arial,sans-serif',verdana:'Verdana,sans-serif',trebuchet:'"Trebuchet MS",sans-serif',georgia:'Georgia,serif',serif:'Georgia,serif',mono:'Consolas,monospace',rajdhani:'"SFRajdhani",sans-serif'};
const loadedFonts=new Map<string,Promise<FontFace>>();
export async function applyVisual(raw:unknown){
 const current=++revision,v=normalizeVisual(raw),root=document.documentElement,classic=v.skin==='classic98';cancelAnimationFrame(frame);
 Object.assign(root.dataset,{compactCentered:String(v.centerCompact),animations:v.motion?'on':'off',navigationPosition:v.layout,navigationLabels:String(v.labels),windowControls:classic?'default':v.controls,scrollbarStyle:v.scrollbar,interfaceStyle:classic?'classic98':'default',visualIcons:classic?'retro98':v.icons,windowShape:v.border.shape==='theme'?(root.dataset.windowShape??'off'):v.border.shape});
 window.dispatchEvent(new Event('sf-icon-style'));root.style.setProperty('--custom-window-radius',`${v.border.radius}px`);
 if(v.background.enabled){root.style.setProperty('--bg',v.background.colors[0]);root.style.setProperty('--theme-gradient',customBackground(v.background));root.dataset.gradient='on';root.dataset.wallpaper='off';root.style.setProperty('--visual-intensity',String(v.background.intensity/100));}
 const base=v.background.enabled?v.background.colors: [getComputedStyle(root).getPropertyValue('--bg').trim()];
 const luminance=base.reduce((sum,c)=>{const rgb=/^#[a-f\d]{6}$/i.test(c)?[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255):[0,0,0];return sum+rgb.reduce((n,c,i)=>n+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0);},0)/base.length;
 root.dataset.tone=classic||luminance>.36?'light':'dark';root.style.colorScheme='normal';
 const light=root.dataset.tone==='light';
 if(light){for(const [k,x] of Object.entries({'--text':'#414b58','--text-2':'#596777','--muted':'#657184','--panel':'#f5f7fa','--surface':'#edf0f5','--surface-2':'#e2e7ee','--line':'#d1d8e1','--line-soft':'#1f304510','--disabled':'#96a0ad','--ready':'#34846c','--danger':'#bb4c59','--status-warning':'#99762e'}))root.style.setProperty(k,x);}
 if(v.accent.mode!=='base'){root.style.setProperty('--ember',v.accent.colors[0]);root.style.setProperty('--ember-strong',v.accent.colors[0]);root.style.setProperty('--ember-soft',`${v.accent.colors[0]}22`);root.style.setProperty('--accent-rgb',v.accent.colors[0].slice(1).match(/../g)!.map(x=>parseInt(x,16)).join(','));}
 if(v.font.startsWith('custom:')&&'__TAURI_INTERNALS__' in window){const id=v.font.slice(7);let promise=loadedFonts.get(id);if(!promise){promise=invoke<string>('read_custom_font',{id}).then(async data=>{const font=new FontFace(`SFT-${id}`,`url("${data}")`);await font.load();document.fonts.add(font);return font;});loadedFonts.set(id,promise);}try{await promise;if(current!==revision)return;root.style.setProperty('--theme-font',`"SFT-${id}",sans-serif`);}catch{root.style.setProperty('--theme-font',fonts.system);}}
 else if(v.font!=='system'||classic)root.style.setProperty('--theme-font',classic?fonts.tahoma:fonts[v.font]??fonts.system);
 if('__TAURI_INTERNALS__' in window){if(lastScale!==v.scale){lastScale=v.scale;void getCurrentWebview().setZoom(v.scale).catch(()=>{});}if(lastBrand!==classic){lastBrand=classic;void invoke('set_visual_brand',{classic}).catch(()=>{lastBrand=undefined;});}}
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const animate=(time:number)=>{if(current!==revision)return;const t=root.dataset.animations==='off'||reduced.matches?0:time;
  if(v.background.enabled&&v.background.rgb&&!classic)root.style.setProperty('--theme-gradient',rgbFrame(v.rgb,t).background);
  if(v.accent.mode==='rgb'&&!classic){const f=rgbFrame(v.accentRgb,t);root.style.setProperty('--ember',f.stop1);root.style.setProperty('--ember-strong',f.stop1);root.style.setProperty('--ember-soft',`rgba(${f.first.join(',')},.15)`);root.style.setProperty('--accent-rgb',f.first.join(','));}
  root.style.setProperty('--outline-color',v.border.effect==='rgb'?rgbFrame(v.border.rgb,t).stop1:v.border.color);
  if((v.background.rgb||v.accent.mode==='rgb'||v.border.effect==='rgb')&&!reduced.matches&&root.dataset.animations!=='off')frame=requestAnimationFrame(animate);
 };animate(0);if(!reduced.matches) {cancelAnimationFrame(frame);animate(performance.now());}
}
