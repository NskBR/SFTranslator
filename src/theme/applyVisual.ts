import {syncLogo} from './logo';
import {invoke} from '@tauri-apps/api/core';
import {getCurrentWebview} from '@tauri-apps/api/webview';
import {rgbFrame} from '../domain/rgbTheme';
import {type VisualSettings,customBackground} from './visualSettings';
let frame=0,revision=0,lastScale=0;
const fonts:Record<string,string>={system:'"Inter","Geist","Segoe UI Variable Text","Segoe UI",sans-serif',segoe:'"Segoe UI",sans-serif',tahoma:'Tahoma,sans-serif',arial:'Arial,sans-serif',verdana:'Verdana,sans-serif',trebuchet:'"Trebuchet MS",sans-serif',georgia:'Georgia,serif',serif:'Georgia,serif',mono:'Consolas,monospace',rajdhani:'"SFRajdhani",sans-serif'};
let activeFont: FontFace | undefined;
let pendingFont: {id:string; load:Promise<FontFace>} | undefined;
function useFont(font?: FontFace) {
 if (font===activeFont) return;
 if (activeFont) document.fonts.delete(activeFont);
 if (font) document.fonts.add(font);
 activeFont=font;
}
function loadFont(id:string) {
 if(activeFont?.family === "SFT-"+id) return activeFont;
 if(pendingFont?.id===id) return pendingFont.load;
 const load=invoke<string>("read_custom_font",{id})
   .then(data=>new FontFace("SFT-"+id,'url("'+data+'")').load())
   .finally(()=>{if(pendingFont?.load===load)pendingFont=undefined});
 pendingFont={id,load};
 return load;
}
export async function applyVisual(v:VisualSettings, persistIcon=false){
 const current=++revision,root=document.documentElement,classic=v.skin==='classic98';cancelAnimationFrame(frame);
 Object.assign(root.dataset,{compactCentered:String(v.centerCompact),animations:v.motion?'on':'off',navigationPosition:v.layout,navigationLabels:String(v.labels),windowControls:classic?'default':v.controls,scrollbarStyle:v.scrollbar,interfaceStyle:classic?'classic98':'default',visualIcons:classic?'retro98':v.icons,windowShape:v.border.shape==='theme'?(root.dataset.windowShape??'off'):v.border.shape});
 window.dispatchEvent(new Event('sf-icon-style'));root.style.setProperty('--window-outline-inset', classic || v.border.effect === 'off' ? '0px' : v.border.width + 'px');
 root.style.setProperty('--custom-window-radius',`${v.border.radius}px`);
 if(v.background.enabled){root.style.setProperty('--bg',v.background.colors[0]);root.style.setProperty('--theme-gradient',customBackground(v.background));root.dataset.gradient='on';root.dataset.wallpaper='off';root.style.setProperty('--visual-intensity',String(v.background.intensity/100));}
 const base=v.background.enabled?v.background.colors: [getComputedStyle(root).getPropertyValue('--bg').trim()];
 const luminance=base.reduce((sum,c)=>{const rgb=/^#[a-f\d]{6}$/i.test(c)?[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255):[0,0,0];return sum+rgb.reduce((n,c,i)=>n+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0);},0)/base.length;
 root.dataset.tone=classic||luminance>.36?'light':'dark';root.style.colorScheme=root.dataset.tone;
 const light=root.dataset.tone==='light';
 const panelTokens=Object.fromEntries(['--panel','--surface','--surface-2'].map(k=>[k,root.style.getPropertyValue(k)]));
 if(light){for(const [k,x] of Object.entries({'--text':'#414b58','--text-2':'#596777','--muted':'#657184','--panel':'#f5f7fa','--surface':'#edf0f5','--surface-2':'#e2e7ee','--line':'#d1d8e1','--line-soft':'#1f304510','--disabled':'#96a0ad','--ready':'#34846c','--danger':'#bb4c59','--status-warning':'#99762e'}))root.style.setProperty(k,x);}
 const css=getComputedStyle(root);root.style.setProperty('--logo-primary',css.getPropertyValue('--ember'));root.style.setProperty('--logo-secondary',css.getPropertyValue('--ember-strong'));syncLogo(v,false,persistIcon);
 if(light&&root.dataset.preset){
  // A preset supplies its own raised surfaces. Preserve the fallback for custom backgrounds.
  for(const [key,token] of Object.entries(panelTokens))root.style.setProperty(key,token);
 }
 if(v.accent.mode!=='base'){
 root.style.setProperty('--accent-fill',v.accent.mode==='gradient'&&v.accent.colors.length>1?'linear-gradient(135deg,'+v.accent.colors.join(',')+')':'var(--ember)');
 root.style.setProperty('--ember',v.accent.colors[0]);root.style.setProperty('--ember-strong',v.accent.colors[0]);root.style.setProperty('--ember-soft',`${v.accent.colors[0]}22`);root.style.setProperty('--accent-rgb',v.accent.colors[0].slice(1).match(/../g)!.map(x=>parseInt(x,16)).join(','));}
 if(v.font.startsWith('custom:')&&'__TAURI_INTERNALS__' in window){
   try {
     const font=await loadFont(v.font.slice(7));
     if(current!==revision)return;
     useFont(font);
     root.style.setProperty('--theme-font','"'+font.family+'",sans-serif');
   } catch {
     if(current!==revision)return;
     useFont();
     root.style.setProperty('--theme-font',fonts.system);
   }
 } else {
   useFont();
   if(v.font!=='system'||classic)root.style.setProperty('--theme-font',classic?fonts.tahoma:fonts[v.font]??fonts.system);
 }
 if('__TAURI_INTERNALS__' in window){if(lastScale!==v.scale){lastScale=v.scale;void getCurrentWebview().setZoom(v.scale).catch(()=>{});}}
 const backgroundRgb=!classic&&v.background.enabled&&v.background.rgb;
 const accentRgb=!classic&&v.accent.mode==="rgb";
 root.dataset.rgbBackground=String(backgroundRgb);
 root.dataset.rgbAccent=String(accentRgb);
 if(accentRgb){
   const tint=controlTint(v.accentRgb.colors,light);
   root.style.setProperty('--ember',tint);
   root.style.setProperty('--ember-strong',tint);
   root.style.setProperty('--ember-soft',tint+'30');
   root.style.setProperty('--accent-rgb',tint.slice(1).match(/../g)!.map(x=>parseInt(x,16)).join(','));
 }else root.style.removeProperty('--rgb-wash');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let last=-Infinity;
 const animate=(time:number)=>{if(current!==revision)return;
  const moving=!classic&&v.motion&&!reduced.matches&&(backgroundRgb||accentRgb||v.border.effect==='rgb');
  if(moving)frame=requestAnimationFrame(animate);
  if(moving&&time-last<16)return;
  last=time;
  const t=moving?time:0;
  const bg=backgroundRgb?rgbFrame(v.rgb,t):null;
  if(bg)root.style.setProperty('--theme-gradient',bg.background);
  if(accentRgb){
    const f=bg&&v.rgb===v.accentRgb?bg:rgbFrame(v.accentRgb,t);
    root.style.setProperty('--accent-fill',f.gradient);
    root.style.setProperty('--rgb-wash',f.wash);
  }
  root.style.setProperty('--outline-color',v.border.effect==='rgb'?rgbFrame(v.border.rgb,t).stop1:v.border.color);
 };animate(performance.now());
}

// Use the first legible palette stop for text while the button rim moves independently.
function controlTint(colors:string[],light:boolean){
 const luma=(hex:string)=>[1,3,5].reduce((sum,i,k)=>{
   const c=parseInt(hex.slice(i,i+2),16)/255;
   return sum+[.2126,.7152,.0722][k]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
 },0);
 const surface=getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
 const bg=luma(/^#[0-9a-f]{6}$/i.test(surface)?surface:light?'#edf0f5':'#20252b');
 const contrast=(hex:string)=>{const c=luma(hex);return (Math.max(c,bg)+.05)/(Math.min(c,bg)+.05);};
 return colors.find(c=>contrast(c)>=4.5)??(contrast('#ffffff')>contrast('#000000')?'#ffffff':'#000000');
}
