import {normalizeLogo,type LogoSettings} from './logo';
import {defaultRgbConfig,normalizeRgbConfig,type RgbConfig} from '../domain/rgbTheme';
export type Layout='left'|'right'|'top'|'bottom'|'titlebar';
export type Controls='default'|'rounded'|'outlined'|'traffic'|'compact'|'minimal'|'xbox'|'playstation'|'nintendo'|'apple';
export interface VisualSettings {
 logo:LogoSettings;
 motion:boolean;layout:Layout;labels:boolean;centerCompact:boolean;controls:Controls;icons:'normal'|'solid';skin:'modern'|'classic98';scrollbar:'default'|'thin'|'rounded'|'accent'|'glow'|'hidden';inertia:boolean;strength:'soft'|'strong';scale:number;font:string;
 background:{enabled:boolean;colors:string[];type:'linear'|'radial';angle:number;intensity:number;rgb:boolean};accent:{manualMode?:'solid'|'gradient'|'rgb';mode:'base'|'solid'|'gradient'|'rgb';colors:string[]};rgb:RgbConfig;accentRgb:RgbConfig;
 border:{shape:'theme'|'rounded'|'square'|'cut'|'diagonal'|'bottom-cut';radius:number;effect:'off'|'solid'|'neon'|'rgb';width:number;color:string;glow:number;rgb:RgbConfig};
 profiles:Array<{name:string;kind:'background'|'rgb'|'accentRgb'|'border';config:unknown}>;
}
export const defaultVisual:VisualSettings={logo:normalizeLogo(),motion:true,layout:'left',labels:true,centerCompact:true,controls:'default',icons:'normal',skin:'modern',scrollbar:'default',inertia:false,strength:'soft',scale:1,font:'system',background:{enabled:false,colors:['#161a1e','#080e16'],type:'linear',angle:135,intensity:75,rgb:false},accent:{mode:'base',colors:['#3b82f6','#8b5cf6']},rgb:defaultRgbConfig,accentRgb:defaultRgbConfig,border:{shape:'theme',radius:12,effect:'off',width:2,color:'#06b6d4',glow:12,rgb:defaultRgbConfig},profiles:[]};
const one=<T extends string>(x:unknown,values:readonly T[],fallback:T):T=>values.includes(x as T)?x as T:fallback;
const num=(x:unknown,f:number,min:number,max:number)=>typeof x==='number'&&Number.isFinite(x)?Math.min(max,Math.max(min,x)):f;
const color=(x:unknown,f:string)=>typeof x==='string'&&/^#[a-f\d]{6}$/i.test(x)?x:f;
const colors=(x:unknown,f:string[],max:number)=>Array.isArray(x)&&x.length?x.slice(0,max).map(c=>color(c,'#161a1e')):[...f];
export function normalizeVisual(raw:unknown):VisualSettings {
 const v=(raw&&typeof raw==='object'?raw:{}) as Partial<VisualSettings>,d=defaultVisual,b=v.background??d.background,a=v.accent??d.accent,c=v.border??d.border;
 return {logo:normalizeLogo(v.logo),centerCompact:v.centerCompact!==false,motion:v.motion!==false,layout:one(v.layout,['left','right','top','bottom','titlebar'],'left'),labels:v.labels!==false,controls:one(v.controls,['default','rounded','outlined','traffic','compact','minimal','xbox','playstation','nintendo','apple'],'default'),icons:v.icons==='solid'?'solid':'normal',skin:v.skin==='classic98'?'classic98':'modern',scrollbar:one(v.scrollbar,['default','thin','rounded','accent','glow','hidden'],'default'),inertia:v.inertia===true,strength:v.strength==='strong'?'strong':'soft',scale:num(v.scale,1,.8,1.5),font:typeof v.font==='string'&&(/^(system|segoe|tahoma|arial|verdana|trebuchet|georgia|serif|mono|rajdhani)$/.test(v.font)||/^custom:[a-f0-9]{64}$/.test(v.font))?v.font:'system',background:{enabled:b.enabled===true,colors:colors(b.colors,d.background.colors,4),type:b.type==='radial'?'radial':'linear',angle:num(b.angle,135,0,360),intensity:num(b.intensity,75,10,100),rgb:b.rgb===true},accent:{manualMode:one(a.manualMode,['solid','gradient','rgb'] as const,'solid'),mode:one(a.mode,['base','solid','gradient','rgb'],'base'),colors:colors(a.colors,d.accent.colors,2)},rgb:normalizeRgbConfig(v.rgb),accentRgb:normalizeRgbConfig(v.accentRgb),border:{shape:one(c.shape,['theme','rounded','square','cut','diagonal','bottom-cut'],'theme'),radius:num(c.radius,12,0,28),effect:one(c.effect,['off','solid','neon','rgb'],'off'),width:num(c.width,2,1,6),color:color(c.color,'#06b6d4'),glow:num(c.glow,12,0,24),rgb:normalizeRgbConfig(c.rgb)},profiles:Array.isArray(v.profiles)?v.profiles.filter(p=>p&&typeof p.name==='string'&&['background','rgb','accentRgb','border'].includes(p.kind)).slice(0,48).map(p=>({...p,name:p.name.trim().slice(0,32)})):[]};
}
export const visualGradient=(v:VisualSettings['background'])=>v.type==='radial'?`radial-gradient(circle,${v.colors.join(',')})`:`linear-gradient(${v.angle}deg,${v.colors.join(',')})`;

export function isLightBackground(colors:string[]):boolean {
 return colors.reduce((sum,color)=>sum+[1,3,5].reduce((n,i,j)=>n+parseInt(color.slice(i,i+2),16)*[.2126,.7152,.0722][j],0),0)/colors.length>150;
}
export function customBackground(background:VisualSettings['background']):string {
 const rgb=isLightBackground(background.colors)?'248,250,252':'8,11,16';
 const alpha=1-background.intensity/100;
 return `linear-gradient(rgba(${rgb},${alpha}),rgba(${rgb},${alpha})),${visualGradient(background)}`;
}


export function appearanceVisual(appearance: import("../types").ThemePreferences) {
 const visual=normalizeVisual(appearance.visual);
 // Migrate a saved accent from before the visual editor without overriding new preferences.
 if(!appearance.visual?.accent && appearance.accent && /^#[a-f0-9]{6}$/i.test(appearance.accent)){
   visual.accent={mode:"solid",colors:[appearance.accent]};
 }
 return visual;
}
