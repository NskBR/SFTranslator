import {RangeField} from "../components/ui/RangeField";
import { UiSelect } from "../components/ui/UiSelect";
import {AppearanceStudio} from "./AppearanceStudio";
import {themeImage} from "./themeImages";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { ImagePlus, PackagePlus, Plus, Palette, Trash2 } from "../components/icons";
import type { AppSettings, ThemePreferences } from "../types";
import { defaultAppearance, type LocalTheme, type ThemeImage } from "./presets";
import { compileCustomCss } from "./customCss";
import { baseThemeSettings } from "./baseThemeSettings";
import { OfficialThemes } from "./OfficialThemes";

function LocalPreview({id}:{id?:string}) {
  const node=useRef<HTMLSpanElement>(null);
  const [src,setSrc]=useState<string>();
  useEffect(()=>{
    if(!id || !node.current)return;
    let disposed=false;
    let url:string|undefined;
    const load=()=>void themeImage(id).then(blob=>{
      if(disposed)return;
      url=URL.createObjectURL(blob);
      setSrc(url);
    }).catch(()=>{ /* Keep the palette icon if the preview is missing. */ });
    const observer=typeof IntersectionObserver==="undefined" ? null :
      new IntersectionObserver(entries=>{
        if(!entries.some(entry=>entry.isIntersecting))return;
        observer?.disconnect();
        load();
      },{rootMargin:"260px"});
    if(observer)observer.observe(node.current);
    else load();
    return ()=>{
      disposed=true;
      observer?.disconnect();
      if(url)URL.revokeObjectURL(url);
    };
  },[id]);
  return <span ref={node}>{src ? <img src={src} decoding="async" alt=""/> : <Palette size={24}/>}</span>;
}

export function AppearanceSettings({ settings, onChange, onError }: {
  settings: AppSettings; onChange: (value: AppSettings) => void; onError: (message: string) => void;
}) {
  const appearance = { ...defaultAppearance, ...settings.appearance };

  const [images, setImages] = useState<ThemeImage[]>([]);
  const [themes, setThemes] = useState<LocalTheme[]>([]);
  const [busy, setBusy] = useState(false);
  const [cssDraft, setCssDraft] = useState(appearance.customCss);
  const available = "__TAURI_INTERNALS__" in window;
  const update = (change: Partial<ThemePreferences>) => onChange({ ...settings, appearance: { ...appearance, ...change } });
  const selectBaseTheme = (theme: AppSettings["theme"]) => onChange(baseThemeSettings(settings,theme));
  useEffect(() => setCssDraft(appearance.customCss), [appearance.customCss]);

  useEffect(() => {
    if (!available) return;
    Promise.all([invoke<ThemeImage[]>("list_theme_images"), invoke<LocalTheme[]>("list_local_themes")])
      .then(([loadedImages, loadedThemes]) => { setImages(loadedImages); setThemes(loadedThemes); })
      .catch(error => onError(String(error)));
  }, [available, onError]);

  const importAsset = async (kind: "image" | "zip") => {
    if (!available || busy) return;
    try {
      const path = await open({ multiple: false, filters: kind === "zip" ? [{ name: "Tema local", extensions: ["zip"] }] : [{ name: "Imagem", extensions: ["png", "gif"] }] });
      if (!path || typeof path !== "string") return;
      setBusy(true);
      if (kind === "zip") {
        const theme = await invoke<LocalTheme>("import_local_theme", { path });
        setThemes(await invoke<LocalTheme[]>("list_local_themes"));
        update({ visual: {...appearance.visual,skin:"modern",background:{...appearance.visual?.background,enabled:false}} as ThemePreferences["visual"], localThemeId: theme.id, officialThemeId: null, localThemeVariant: 0, imageId: null });
      } else {
        const image = await invoke<ThemeImage>("import_theme_image", { path });
        setImages(await invoke<ThemeImage[]>("list_theme_images"));
        update({ imageId: image.id, localThemeId: null, officialThemeId: null });
      }
    } catch (error) { onError(String(error)); }
    finally { setBusy(false); }
  };

  const removeTheme = async (theme: LocalTheme) => {
    try {
      await invoke("delete_local_theme", { id: theme.id });
      setThemes(current => current.filter(item => item.id !== theme.id));
      if (appearance.localThemeId === theme.id) update({ localThemeId: null });
    } catch (error) { onError(String(error)); }
  };

  return <div className="appearance-settings">
    <AppearanceStudio settings={settings} onChange={onChange} onError={onError} onSelectTheme={selectBaseTheme}/>

    <OfficialThemes settings={settings} onChange={onChange}/>

    <section className="settings-panel local-gallery">
      <div className="settings-panel-heading">
        <div className="settings-panel-icon"><PackagePlus size={18}/></div>
        <div><h2>Temas locais</h2><p>Importe um ZIP com theme.json e imagens PNG/GIF, no formato do SFDownloader.</p></div>
        <button className="secondary local-add" aria-label="Adicionar tema local" type="button" disabled={!available || busy} onClick={() => void importAsset("zip")}><Plus size={15}/>Adicionar</button>
      </div>
      {!!themes.length && <div className="local-cards">{themes.map(theme => {
        const active = appearance.localThemeId === theme.id;
        const preview = theme.variants[active ? appearance.localThemeVariant : 0]?.preview;
        return <article key={theme.id}>
          <button className="local-pick" type="button" aria-pressed={active} onClick={() => update({ visual: {...appearance.visual,skin:"modern",background:{...appearance.visual?.background,enabled:false}} as ThemePreferences["visual"], localThemeId: theme.id, officialThemeId: null, localThemeVariant: active?appearance.localThemeVariant:0, imageId: null })}>
            <LocalPreview key={preview} id={preview}/>
            <b data-tip={theme.name}>{theme.name}</b>
            <small>{active?"Atual · ":""}{theme.author || "Autor não informado"} · {theme.variants.length} {theme.variants.length === 1 ? "variação" : "variações"}</small>
          </button>
          <button type="button" className="local-remove" data-tip="Remover tema" aria-label={`Remover ${theme.name}`} onClick={() => void removeTheme(theme)}><Trash2 size={14}/></button>
          {active && theme.variants.length>1 && <UiSelect ariaLabel="Variação do tema" value={String(appearance.localThemeVariant)} onChange={v=>update({localThemeVariant:Number(v)})} searchable={theme.variants.length>5} options={theme.variants.map((variant,index)=>({value:String(index),label:variant.name}))}/>}
        </article>
      })}</div>}
    </section>

    <section className="settings-panel">
      <div className="settings-panel-heading"><div className="settings-panel-icon"><ImagePlus size={18}/></div><div><h2>Imagem e gradiente</h2><p>Imagens locais ficam no armazenamento do app e funcionam offline.</p></div></div>
      <div className="appearance-inline"><label className="settings-field">Gradiente<UiSelect ariaLabel="Gradiente" value={appearance.gradient} searchable={false} onChange={gradient=>update({gradient:gradient as ThemePreferences["gradient"]})} options={[{value:"none",label:"Nenhum"},{value:"aurora",label:"Aurora"},{value:"sunset",label:"Pôr do sol"},{value:"ocean",label:"Oceano"},{value:"cyberpunk",label:"Cyberpunk"}]}/></label><label className="settings-field">Ângulo: {appearance.gradientAngle}°<RangeField min="0" max="360" value={appearance.gradientAngle} onChange={event => update({ gradientAngle: Number(event.target.value) })}/></label></div>
      <div className="appearance-inline"><button className="secondary" type="button" disabled={!available || busy} onClick={() => void importAsset("image")}>Importar PNG/GIF</button><label className="settings-field">Imagem de fundo<UiSelect ariaLabel="Imagem de fundo" value={images.some(image=>image.id===appearance.imageId)?appearance.imageId!:""} onChange={id=>update({imageId:id||null,localThemeId:null,officialThemeId:null})} options={[{value:"",label:"Nenhuma"},...images.map(image=>({value:image.id,label:image.name}))]}/></label></div>
    </section>

    <section className="settings-panel appearance-css-panel">
      <div className="settings-panel-heading"><div className="settings-panel-icon"><Palette size={18}/></div><div><h2>CSS personalizado</h2><p>Regras visuais locais, limitadas a componentes e propriedades seguros.</p></div></div>
      <p>Seletores: <code>.game-card</code>, <code>.settings-panel</code>, <code>.model-card</code>, <code>aside nav button</code>, <code>.page-heading h1</code>, <code>.sidebar-overview</code>, <code>.theme-tile</code>.</p>
      <p>Propriedades: cor, fundo, borda, raio, espaçamento de letras e tamanho da fonte.</p>
      <textarea aria-label="CSS personalizado" value={cssDraft} maxLength={8192} spellCheck={false} placeholder={".game-card { border-radius: 16px; border-color: #445566; }"} onChange={event => setCssDraft(event.target.value)}/>
      <div className="appearance-css-actions"><button className="secondary" type="button" onClick={() => { try { compileCustomCss(cssDraft); update({ customCss: cssDraft }); } catch (error) { onError(String(error)); } }}>Aplicar CSS</button><button className="secondary" type="button" onClick={() => { setCssDraft(""); update({ customCss: "" }); }}>Limpar</button></div>
    </section>
  </div>;
}
