import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {AppearanceStudio} from './AppearanceStudio';
import {initialSettings} from './presets';
import {applyTheme} from './applyTheme';
vi.mock('./applyTheme',()=>({applyTheme:vi.fn(async()=>{})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.setAttribute('open','');}});
it('previews the layout, cancels without persisting, and commits only on Apply',async()=>{
 const save=vi.fn();render(<AppearanceStudio settings={initialSettings} onChange={save} onError={vi.fn()} baseGallery={null}/>);
 fireEvent.click(screen.getByRole('button',{name:'Layout Navegação, formato e contorno'}));
 fireEvent.click(screen.getByRole('button',{name:'Abas no topo'}));
 expect(save).not.toHaveBeenCalled();expect(vi.mocked(applyTheme).mock.calls.slice(-1)[0]?.[0].appearance.visual?.layout).toBe('top');
 fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));expect(save).not.toHaveBeenCalled();expect(vi.mocked(applyTheme).mock.calls.slice(-1)[0]?.[0]).toEqual(initialSettings);
 fireEvent.click(screen.getByRole('button',{name:'Layout Navegação, formato e contorno'}));fireEvent.click(screen.getByRole('button',{name:'Barra à direita'}));fireEvent.click(screen.getByRole('button',{name:'Aplicar'}));expect(save.mock.calls[0][0].appearance.visual.layout).toBe('right');
});
it('keeps RGB accent independent from the background draft',()=>{
 const save=vi.fn();render(<AppearanceStudio settings={initialSettings} onChange={save} onError={vi.fn()} baseGallery={null}/>);
 fireEvent.click(screen.getByRole('button',{name:'Configurar destaque RGB'}));fireEvent.click(screen.getByRole('button',{name:'Rápido'}));fireEvent.click(screen.getByRole('button',{name:'Aplicar'}));
 const v=save.mock.calls[0][0].appearance.visual;expect(v.accent.mode).toBe('rgb');expect(v.background.enabled).toBe(false);expect(v.accentRgb.duration).toBe(6);
});
