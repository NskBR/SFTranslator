import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {AppearanceStudio} from './AppearanceStudio';
import {defaultVisual} from './visualSettings';
import {initialSettings} from './presets';
import {applyTheme} from './applyTheme';
vi.mock('./applyTheme',()=>({applyTheme:vi.fn(async()=>{})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.setAttribute('open','');}});
it('previews the layout, cancels without persisting, and commits only on Apply',async()=>{
 const save=vi.fn();render(<AppearanceStudio settings={initialSettings} onChange={save} onError={vi.fn()} onSelectTheme={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Layout Navegação, formato e contorno'}));
 fireEvent.click(screen.getByRole('button',{name:'Abas no topo'}));
 expect(save).not.toHaveBeenCalled();expect(vi.mocked(applyTheme).mock.calls.slice(-1)[0]?.[0].appearance.visual?.layout).toBe('top');
 fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));expect(save).not.toHaveBeenCalled();expect(vi.mocked(applyTheme).mock.calls.slice(-1)[0]?.[0]).toEqual(initialSettings);
 fireEvent.click(screen.getByRole('button',{name:'Layout Navegação, formato e contorno'}));fireEvent.click(screen.getByRole('button',{name:'Barra à direita'}));fireEvent.click(screen.getByRole('button',{name:'Aplicar'}));expect(save.mock.calls[0][0].appearance.visual.layout).toBe('right');
});
it('keeps RGB accent independent from the background draft',()=>{
 const save=vi.fn();render(<AppearanceStudio settings={{...initialSettings,appearance:{...initialSettings.appearance,visual:{...defaultVisual,accent:{mode:"solid",colors:["#abcdef"]}}}}} onChange={save} onError={vi.fn()} onSelectTheme={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Configurar destaque RGB'}));fireEvent.change(screen.getByRole('slider',{name:'Velocidade do RGB'}),{target:{value:54}});fireEvent.click(screen.getByRole('button',{name:'Aplicar e salvar'}));
 const v=save.mock.calls[0][0].appearance.visual;expect(v.accent.mode).toBe('rgb');expect(v.background.enabled).toBe(false);expect(v.accentRgb.duration).toBe(6);
});

it('keeps per-design colors while switching tabs and only persists on Apply',()=>{
 const save=vi.fn();
 render(<AppearanceStudio settings={initialSettings} onChange={save} onError={vi.fn()} onSelectTheme={vi.fn()}/>);
 const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}));
 click(/^Ícones e controles/);
 click('Dicionário');click('Letra Я');click('#ef4444');
 click('Diálogo');click('Balão da frente');click('#10b981');
 click('Ícones');click('Logo');
 const toggle=screen.getByRole('switch',{name:'Adaptar ao tema'});
 fireEvent.click(toggle);click('Paleta do tema');fireEvent.click(toggle);
 expect(save).not.toHaveBeenCalled();
 click('Aplicar');
 expect(save.mock.calls[0][0].appearance.visual.logo).toMatchObject({id:'chat',adaptive:false,source:'theme',paints:{book:{4:'#ef4444'},chat:{2:'#10b981'}}});
});

it('rejects invalid imported logo data and bounds outline widths',async()=>{
 const {normalizeLogo}=await import('./logo');
 expect(normalizeLogo(JSON.parse('{"id":"bad","paints":{"sf":{"0":"url(fake)","width":90,"1":"#123abc"},"bad":{"width":1}}}')))
 .toEqual({id:'auto',adaptive:false,source:'accent',paints:{sf:{width:4,1:'#123abc'}}});
});

it('remembers a manual accent across automatic mode and a theme switch',()=>{
 const save=vi.fn();
 const studio=(settings:typeof initialSettings)=><AppearanceStudio settings={settings} onChange={save} onError={vi.fn()} onSelectTheme={vi.fn()}/>;
 const view=render(studio(initialSettings));
 const toggle=()=>fireEvent.click(screen.getByRole("switch",{name:"Cor de destaque automática"}));
 const latest=()=>save.mock.calls[save.mock.calls.length-1][0];
 expect(screen.queryByLabelText("Destaque #ef4444")).toBeNull();
 toggle();view.rerender(studio(latest()));
 fireEvent.click(screen.getByLabelText("Destaque #ef4444"));
 view.rerender(studio(latest()));toggle();
 expect(latest().appearance.visual.accent.mode).toBe("base");
 view.rerender(studio({...latest(),theme:"forest"}));toggle();
 expect(latest().appearance.visual.accent).toMatchObject({mode:"solid",colors:["#ef4444"]});
});

it('previews RGB over a wallpaper, restores on cancel and saves the theme with separate profiles',()=>{
 const save=vi.fn();
 const settings={...initialSettings,appearance:{...initialSettings.appearance,localThemeId:'existing',visual:{...defaultVisual,profiles:[{kind:'accentRgb' as const,name:'Teste',config:defaultVisual.accentRgb}]}}};
 render(<AppearanceStudio settings={settings} onChange={save} onError={vi.fn()} onSelectTheme={vi.fn()}/>);
 const open=()=>fireEvent.click(screen.getByRole('button',{name:'Configurar RGB'}));
 open();
 expect(vi.mocked(applyTheme)).toHaveBeenLastCalledWith(expect.objectContaining({theme:'rgb-spectrum'}));
 fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));
 expect(vi.mocked(applyTheme)).toHaveBeenLastCalledWith(settings);
 expect(save).not.toHaveBeenCalled();
 open();
 fireEvent.click(screen.getByRole('switch',{name:'Inverter sequência das cores'}));
 fireEvent.change(screen.getByLabelText('Nome do perfil RGB'),{target:{value:'Teste'}});
 fireEvent.click(screen.getByRole('button',{name:'Salvar perfil'}));
 fireEvent.click(screen.getByRole('button',{name:'Aplicar e salvar'}));
 const next=save.mock.calls[0][0];
 expect(next.theme).toBe('rgb-spectrum');
 expect(next.appearance.localThemeId).toBeNull();
 expect(next.appearance.visual.profiles.map((p:{kind:string})=>p.kind)).toEqual(['accentRgb','rgb']);
 expect(next.appearance.visual.rgb.reverse).toBe(true);
 expect(next.appearance.visual.accentRgb.reverse).toBe(false);
});

it('uses SF Diálogo by default and preserves the legacy SF mark and its colors',async()=>{
 const {syncLogo,logoArt,normalizeLogo}=await import('./logo');
 const icon=document.createElement('link');
 icon.rel='icon';
 document.head.appendChild(icon);
 try{
   const paints={sf:{0:'#123abc'}};
   for(const id of ['sf','sfLanguage','sfFlow','auto'] as const){
     const v={...defaultVisual,logo:normalizeLogo({id,paints})};
     syncLogo(v);
     expect(icon.href).toBe(logoArt(v,id==='auto'?'sfDialogue':id).url);
     expect(v.logo.paints.sf).toEqual(paints.sf);
   }
 }finally{icon.remove();}
});

it('keeps the chosen inertia strength while disabled and discards cancelled animation edits',()=>{
 const save=vi.fn();
 render(<AppearanceStudio settings={initialSettings} onChange={save} onError={vi.fn()} onSelectTheme={vi.fn()}/>);
 const open=()=>fireEvent.click(screen.getByRole('button',{name:/Movimento e rolagem/}));
 open();
 fireEvent.click(screen.getByRole('switch',{name:'Animações da interface'}));
 fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));
 expect(save).not.toHaveBeenCalled();
 expect(vi.mocked(applyTheme)).toHaveBeenLastCalledWith(initialSettings);
 open();
 fireEvent.click(screen.getByRole('button',{name:'Inércia'}));
 const toggle=screen.getByRole('switch',{name:'Inércia na rolagem'});
 const strong=screen.getByRole('button',{name:'Forte'}) as HTMLButtonElement;
 expect(strong.disabled).toBe(true);
 fireEvent.click(toggle);
 fireEvent.click(strong);
 fireEvent.click(toggle);
 expect(strong.disabled).toBe(true);
 expect(strong.getAttribute('aria-pressed')).toBe('true');
 fireEvent.click(screen.getByRole('button',{name:'Aplicar'}));
 expect(save.mock.calls[0][0].appearance.visual).toMatchObject({motion:true,inertia:false,strength:'strong'});
});
