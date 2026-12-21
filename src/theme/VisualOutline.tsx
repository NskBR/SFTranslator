import {useLayoutEffect,useRef,useState} from 'react';
import {roundedOutlinePath} from '../domain/windowOutlineGeometry';
import type {VisualSettings} from './visualSettings';
/** Read the actual painted frame, so outlines follow theme radii and custom cuts alike. */
export function VisualOutline({value}:{value:VisualSettings}) {
 const ref=useRef<SVGSVGElement>(null),[geometry,setGeometry]=useState({width:1,height:1,path:''});
 useLayoutEffect(()=>{
  const frame=ref.current?.parentElement;if(!frame)return;
  const refresh=()=>{
   const style=getComputedStyle(frame),width=frame.clientWidth,height=frame.clientHeight;
   const coordinate=(raw:string,size:number)=>{const v=raw.trim();if(v.startsWith('calc(')){const match=/([\d.]+)%\s*([-+])\s*([\d.]+)px/.exec(v);if(match)return size*Number(match[1])/100+(match[2]==='-'?-1:1)*Number(match[3]);}return v.endsWith('%')?size*parseFloat(v)/100:parseFloat(v)||0;};
   const points=style.clipPath.startsWith('polygon(')?style.clipPath.slice(8,-1).split(','):[];
   const radius=(raw:string)=>{const parts=raw.trim().split(/\s+/);return [coordinate(parts[0],width),coordinate(parts[1]||parts[0],height)];};
   let radii=[style.borderTopLeftRadius,style.borderTopRightRadius,style.borderBottomRightRadius,style.borderBottomLeftRadius].map(radius);
   const round=/round\s+([^)]*)/.exec(style.clipPath);
   if(round){const values=round[1].trim().split(/\s+/);const expanded=values.length===1?[values[0],values[0],values[0],values[0]]:values.length===2?[values[0],values[1],values[0],values[1]]:values.length===3?[values[0],values[1],values[2],values[1]]:values;radii=expanded.slice(0,4).map(radius);}
   const path=points.length?points.map((point,i)=>{const xy=point.trim().match(/calc\([^)]*\)|[^\s]+/g)||[];return `${i?'L':'M'}${coordinate(xy[0]||'0',width)} ${coordinate(xy[1]||'0',height)}`;}).join(' ')+' Z':roundedOutlinePath(width,height,radii);
   setGeometry(current=>current.width===width&&current.height===height&&current.path===path?current:{width,height,path});
  };
  refresh();const resize=new ResizeObserver(refresh);resize.observe(frame);
  const changes=new MutationObserver(refresh);changes.observe(document.documentElement,{attributes:true,attributeFilter:['data-window-shape','data-theme','data-official-theme','data-local-preset','data-interface-style','data-window-maximized']});
  return()=>{resize.disconnect();changes.disconnect();};
 },[value.border.shape,value.border.radius]);
 const b=value.border;
 return <svg ref={ref} className="visual-window-outline" width="100%" height="100%" viewBox={`0 0 ${geometry.width} ${geometry.height}`} aria-hidden="true" style={{display:b.effect==='off'||value.skin==='classic98'?'none':undefined,filter:b.effect==='neon'?`drop-shadow(0 0 ${b.glow/3}px var(--outline-color))`:undefined}}><path d={geometry.path} fill="none" stroke="var(--outline-color)" strokeWidth={b.width*2}/></svg>;
}
