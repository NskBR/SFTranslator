import type {CSSProperties} from 'react';
/** Shared miniature: the same sidebar, two content cards and accent strip as SFDownloader. */
export function ThemePreview({background,accent='#3b82f6'}:{background:string;accent?:string}) {
 return <span className="family-theme-preview" style={{background,'--preview-accent':accent} as CSSProperties}><span className="family-mini-sidebar"><i/><i/><i/><i/><i/></span><span className="family-mini-main"><i className="family-mini-topbar"/><span className="family-mini-card"><i/><i/></span><span className="family-mini-card"><i/><i/></span></span><i className="family-mini-glow"/></span>;
}
