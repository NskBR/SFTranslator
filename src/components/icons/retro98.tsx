import type {LucideProps} from 'lucide-react';
import type {ReactNode} from 'react';

// Original artwork on a 16px grid: opaque colours and stepped silhouettes,
// rather than a colour filter over the modern outline icons.
const folder=<><path fill="#806000" d="M1 4h6l2 2h6v8H1z"/><path fill="#ffff80" d="M2 5h4l2 2h6v2H2z"/><path fill="#e8b828" d="M2 8h13l-2 6H1z"/><path stroke="#fff8c0" d="M2 8h12"/></>;
const paper=<><path fill="#404040" d="M3 1h7l3 3v11H3z"/><path fill="#fff" d="M4 2h5v3h3v9H4z"/><path fill="#c0c0c0" d="M10 2v2h2z"/><path stroke="#606080" d="M5 7h6M5 9h6M5 11h4"/></>;
const screen=<><path fill="#404040" d="M1 2h14v10H1z"/><path fill="#fff" d="M2 3h12v8H2z"/><path fill="#008080" d="M3 4h10v6H3z"/><path fill="#808080" d="M7 12h2v2h3v1H4v-1h3z"/></>;
const art:Record<string,ReactNode>={
 Folder:folder,FolderOpen:folder,FileText:paper,
 Download:<>{screen}<path fill="#004000" d="M8 4h3v4h3l-4 5-4-5h2z"/><path fill="#40e040" d="M9 4h1v5h2l-2 2-2-2h1z"/></>,
 Archive:<><path fill="#604000" d="M2 4h12v10H2z"/><path fill="#c89850" d="M3 6h10v7H3z"/><path fill="#f0d090" d="M1 3h14v3H1z"/><path fill="#303030" d="M6 8h4v2H6z"/><path fill="#fff0c0" d="M1 3h14v1H1z"/></>,
 Music2:<><path fill="#000060" d="M6 2h8v10h-2V5H8v8H6z"/><path fill="#4040d0" d="M7 3h6v1H7zM2 12h5v3H2zM9 11h4v3H9z"/></>,
 Video:<><path fill="#202020" d="M1 2h14v12H1z"/><path fill="#8060b0" d="M4 4h8v8H4z"/><path fill="#fff" d="M6 5l4 3-4 3zM2 3h1v2H2zM2 7h1v2H2zM2 11h1v2H2zM13 3h1v2h-1zM13 7h1v2h-1zM13 11h1v2h-1z"/></>,
 Grid2X2:<>{screen}<path fill="#ff4040" d="M4 5h3v2H4z"/><path fill="#ffff40" d="M9 5h3v2H9z"/><path fill="#40ff40" d="M4 8h3v2H4z"/><path fill="#4080ff" d="M9 8h3v2H9z"/></>,
 Magnet:<><path fill="#303030" d="M2 2h4v7h4V2h4v9l-3 3H5l-3-3z"/><path fill="#e03030" d="M3 5h2v5l2 2h2l2-2V5h2v5l-3 3H6l-3-3z"/><path fill="#ddd" d="M3 2h2v3H3zM11 2h2v3h-2z"/></>,
 MoreHorizontal:<>{folder}<path fill="#303030" d="M4 10h2v2H4zM7 10h2v2H7zM10 10h2v2h-2z"/></>,
 Settings:<><path fill="#404040" d="M6 1h4v2h3v3h2v4h-2v3h-3v2H6v-2H3v-3H1V6h2V3h3z"/><path fill="#ddd" d="M6 2h3v2h3v3h2v2h-2v3H9v2H7v-2H4V9H2V7h2V4h2z"/><path fill="#606060" d="M6 6h4v4H6z"/><path fill="#fff" d="M6 6h3v1H7v2H6z"/></>,
 BarChart3:<><path fill="#fff" stroke="#606060" d="M1.5 1.5h13v13h-13z"/><path fill="#000080" d="M3 9h2v4H3z"/><path fill="#008000" d="M7 6h2v7H7z"/><path fill="#b00000" d="M11 3h2v10h-2z"/></>,
 Info:<><path fill="#000060" d="M4 1h8l3 3v8l-3 3H4l-3-3V4z"/><path fill="#4040d0" d="M4 2h7l3 3v6l-3 3H5l-3-3V5z"/><path fill="#fff" d="M7 4h2v2H7zM6 7h3v5h1v1H6v-1h1V8H6z"/></>,
 Globe:<><path fill="#000060" d="M4 1h8l3 3v8l-3 3H4l-3-3V4z"/><path fill="#40b0f0" d="M4 2h7l3 3v6l-3 3H5l-3-3V5z"/><path fill="#00a040" d="M4 3h4v3H6v3H3V5zM9 8h4v3h-2v3H9z"/><path fill="#c0ffff" d="M4 2h5v1H4z"/></>,
 Puzzle:<><path fill="#004020" d="M1 4h4V2h4v2h5v4h2v4h-2v3H1v-4h3V8H1z"/><path fill="#40c060" d="M2 5h4V3h2v2h5v4h2v2h-2v3H2v-2h3V7H2z"/></>,
 Palette:<><path fill="#805020" d="M4 2h8l3 3v6l-3 3H3l-2-3V6z"/><path fill="#e8c080" d="M4 3h8l2 3v4l-3 3H4l-2-3V6z"/><path fill="#e03030" d="M4 5h2v2H4z"/><path fill="#2040d0" d="M8 4h2v2H8z"/><path fill="#008040" d="M11 7h2v2h-2z"/><path fill="#fff040" d="M5 10h2v2H5z"/></>,
};
const glyphs:Record<string,ReactNode>={
 Search:<><path fill="#303030" d="M9 9h3v2h2v3h-3v-2H9z"/><path fill="#4080a0" stroke="#202020" d="M2.5 2.5h7v7h-7z"/><path fill="#b0f0ff" d="M3 3h5v1H4v4H3z"/></>,
 Play:<path fill="#008000" stroke="#004000" d="M4 2l9 6-9 6z"/>,Pause:<path fill="#000080" d="M3 2h4v12H3zM10 2h4v12h-4z"/>,
 RefreshCw:<path fill="#008000" d="M3 2h8v2h2V1h2v7H8V6h3V4H4v7h7v2H2V4h1z"/>,
 Link:<><path stroke="#000080" strokeWidth="2" fill="none" d="M7 4H2v5h6V7M9 12h5V7H8v2M5 8h6"/></>,
 ExternalLink:<>{screen}<path stroke="#b00000" strokeWidth="2" fill="none" d="M8 2h6v6M14 2l-7 7"/></>,
 Cpu:<>{screen}<path fill="#202020" d="M5 5h6v4H5z"/><path fill="#80c080" d="M6 6h4v2H6z"/></>,
 SlidersHorizontal:<><path stroke="#404040" d="M2 4h12M2 8h12M2 12h12"/><path fill="#ddd" stroke="#606060" d="M4 2h3v4H4zM10 6h3v4h-3zM5 10h3v4H5z"/></>,
 Languages:<>{paper}<path fill="#000080" d="M8 8h7v7H8z"/><path stroke="#fff" fill="none" d="M10 13l1-3 2 3M10 12h3"/></>,
};
export function Retro98Icon({name,size=24,className,style,'aria-label':label}:LucideProps&{name:string}){
 return <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" className={`sf-retro98-icon ${className??''}`} style={style} data-retro-icon={name} aria-label={label} aria-hidden={label?undefined:true} role={label?'img':undefined} focusable="false">{art[name]??glyphs[name]??paper}</svg>;
}
