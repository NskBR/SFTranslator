import {useState,useSyncExternalStore,type ComponentType} from 'react';
import type {LucideProps} from 'lucide-react';
import {Settings,Download,Archive,FileText,Folder,FolderOpen,Palette,Languages,Search,RefreshCw,Play,Pause,Info,Grid2x2,Terminal,Activity,Plus,Trash2,Check,ExternalLink} from 'kineticons';
const Kineticons={Settings,Download,Archive,FileText,Folder,FolderOpen,Palette,Languages,Search,RefreshCw,Play,Pause,Info,Grid2x2,Terminal,Activity,Plus,Trash2,Check,ExternalLink};
import {Retro98Icon} from './retro98';
const subscribe=(fn:()=>void)=>{window.addEventListener('sf-icon-style',fn);return()=>window.removeEventListener('sf-icon-style',fn);};
const names:Record<string,string>={CircleHelp:'Info',Library:'Folder',Box:'Archive',Boxes:'Grid2x2',LayoutGrid:'Grid2x2',BarChart3:'ChartNoAxesColumnIncreasing',Settings2:'Sliders',Music2:'Music'};
export function themeIcon(Normal:ComponentType<LucideProps>,name:string){
 return function ThemeIcon(props:LucideProps){
  const mode=useSyncExternalStore(subscribe,()=>document.documentElement.dataset.visualIcons??'normal'),[active,setActive]=useState(false);
  if(mode==='retro98')return <Retro98Icon {...props} name={names[name]??name}/>;
  const Solid=(Kineticons as unknown as Record<string,ComponentType<{size?:number;variant:string;css:boolean;active:boolean;trigger:string}>>)[names[name]??name];
  if(mode==='solid'&&Solid)return <span className="sf-animated-icon sf-solid-icon" style={props.style} aria-label={props['aria-label']} aria-hidden={props['aria-label']?undefined:true} onMouseEnter={()=>setActive(document.documentElement.dataset.animatedIcons!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)} onMouseLeave={()=>setActive(false)}><Solid size={typeof props.size==='number'?props.size:24} variant="filled" trigger="manual" active={active} css={true}/></span>;
  return <Normal {...props}/>;
 };
}
