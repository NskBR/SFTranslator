import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {AppTitlebar} from './AppChrome';
import {defaultVisual} from '../../theme/visualSettings';
afterEach(cleanup);
it('keeps Apple order and dispatches each actual window action',()=>{
 const report=vi.fn(),minimize=vi.fn(),maximize=vi.fn(),close=vi.fn();
 render(<AppTitlebar visual={{...defaultVisual,controls:'apple'}} health={[]} version="1.0.1" page="Biblioteca" compact={false} onNavigate={vi.fn()} onAbout={vi.fn()} onUpdate={vi.fn()} onReport={report} onMinimize={minimize} onMaximize={maximize} onClose={close} onDrag={vi.fn()}/>);
 const actions=screen.getAllByRole('button',{name:/^(Fechar|Minimizar|Maximizar)$/});
 fireEvent.click(screen.getByRole('button',{name:'Relatar problema'}));expect(report).toHaveBeenCalledOnce();
 expect(actions.map(button=>button.getAttribute('aria-label'))).toEqual(['Fechar','Minimizar','Maximizar']);
 fireEvent.click(actions[0]);fireEvent.click(actions[1]);fireEvent.click(actions[2]);
 expect(close).toHaveBeenCalledTimes(1);expect(minimize).toHaveBeenCalledTimes(1);expect(maximize).toHaveBeenCalledTimes(1);
});
it('window control SVGs remain direct children even when the application uses solid icons',()=>{
 document.documentElement.dataset.visualIcons='solid';
 render(<AppTitlebar visual={{...defaultVisual,icons:'solid',controls:'playstation'}} health={[]} version="1.0.1" page="Biblioteca" compact={false} onNavigate={vi.fn()} onAbout={vi.fn()} onUpdate={vi.fn()} onMinimize={vi.fn()} onMaximize={vi.fn()} onClose={vi.fn()} onDrag={vi.fn()}/>);
 const action=screen.getByRole('button',{name:'Minimizar'});
 expect(action.querySelector(':scope > svg.lucide')).not.toBeNull();
 expect(action.querySelector('.sf-animated-icon')).toBeNull();
 delete document.documentElement.dataset.visualIcons;
});

it("maximizes on a title double click and only drags after movement", () => {
  const maximize = vi.fn(), drag = vi.fn();
  render(<AppTitlebar visual={defaultVisual} health={[]} version="1.0.6" page="Biblioteca" compact={false}
    onNavigate={vi.fn()} onAbout={vi.fn()} onUpdate={vi.fn()} onMinimize={vi.fn()}
    onMaximize={maximize} onClose={vi.fn()} onDrag={drag} />);
  const bar = screen.getByRole("banner");
  const title = bar.querySelector(".sf-wordmark")!;
  bar.setPointerCapture = vi.fn();
  bar.releasePointerCapture = vi.fn();
  fireEvent.doubleClick(title);
  fireEvent.doubleClick(screen.getByRole("button", { name: "Minimizar" }));
  expect(maximize).toHaveBeenCalledOnce();
  fireEvent(title, new MouseEvent("pointerdown", { bubbles: true, clientX: 10 }));
  fireEvent(bar, new MouseEvent("pointermove", { bubbles: true, buttons: 1, clientX: 12 }));
  expect(drag).not.toHaveBeenCalled();
  fireEvent(bar, new MouseEvent("pointermove", { bubbles: true, buttons: 1, clientX: 16 }));
  expect(drag).toHaveBeenCalledOnce();
});

it("opens the engine statuses without dragging the titlebar and navigates to the manager",()=>{
 vi.stubGlobal("ResizeObserver",class{observe(){}disconnect(){}});
 try {
 const onNavigate=vi.fn(),onDrag=vi.fn();
 const health=["RPG Maker","Unreal","Unity","Ren'Py","Godot"].map((engine,i)=>({
 engine,sourceFound:true,runtimeFound:i!==1,modelFound:i!==2,details:engine,
 native:i===3?{size:1024,names:["MiniSBD"]}:i===4?{size:0,names:[]}:null
 }));
 render(<AppTitlebar visual={defaultVisual} health={health} version="1.1.0" page="Biblioteca" compact onNavigate={onNavigate} onAbout={vi.fn()} onUpdate={vi.fn()} onMinimize={vi.fn()} onMaximize={vi.fn()} onClose={vi.fn()} onDrag={onDrag}/>);
 const button=screen.getByRole("button",{name:"Status dos motores"});
 expect(screen.queryByText("Godot")).toBeNull();
 fireEvent.click(button);
 expect(document.querySelectorAll(".engine-status-row .dot")).toHaveLength(5);
 for(const label of ["Pronto para uso","Falha no motor","Modelo não instalado","Instalar motor","Instalar sem baixar"])expect(screen.getByText(label)).toBeTruthy();
 fireEvent.keyDown(document,{key:"Escape"});
 expect(document.activeElement).toBe(button);
 fireEvent.click(button);
 fireEvent.pointerDown(document.body);
 expect(screen.queryByRole("dialog")).toBeNull();
 fireEvent.click(button);
 fireEvent.click(screen.getByText("Modelo não instalado"));
 expect(onNavigate).toHaveBeenCalledWith("Modelos");
 expect(screen.queryByRole("dialog")).toBeNull();
 fireEvent.click(button);
 fireEvent.click(screen.getByText("Gerenciar motores"));
 expect(onNavigate).toHaveBeenCalledWith("Motores");
 expect(screen.queryByRole("dialog")).toBeNull();
 expect(onDrag).not.toHaveBeenCalled();
 }finally{vi.unstubAllGlobals()}
});

it("counts updates while preserving a model failure and targets the selected engine",()=>{
 vi.stubGlobal("ResizeObserver",class{observe(){}disconnect(){}});
 try{
 const onEngineUpdate=vi.fn(),onNavigate=vi.fn();
 const health=["Unity","Godot"].map(engine=>({engine,details:engine,modelFound:true,sourceFound:true,runtimeFound:true,modelError:engine==="Unity",updateVersion:"1.2.0"}));
 const props={visual:defaultVisual,health,version:"1.1.0",page:"Biblioteca",compact:true,onNavigate,onEngineUpdate,onAbout:vi.fn(),onUpdate:vi.fn(),onMinimize:vi.fn(),onMaximize:vi.fn(),onClose:vi.fn(),onDrag:vi.fn()};
 const view=render(<AppTitlebar {...props}/>);
 expect(screen.getByLabelText("2 atualizações disponíveis").textContent).toBe("2");
 fireEvent.click(screen.getByRole("button",{name:"Status dos motores"}));
 expect(screen.getByText("Falha no modelo").querySelector(".missing")).toBeTruthy();
 fireEvent.click(screen.getByText("Atualizar · v1.2.0"));
 expect(onEngineUpdate).toHaveBeenCalledWith("Godot");
 expect(onNavigate).not.toHaveBeenCalled();
 expect(screen.queryByRole("dialog")).toBeNull();
 view.rerender(<AppTitlebar {...props} health={health.map(h=>({...h,updateVersion:undefined}))}/>);
 expect(document.querySelector(".engine-update-badge")).toBeNull();
 }finally{vi.unstubAllGlobals()}
});

it("opens the specific engine before language models on a fresh installation", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  try {
    const onEngineUpdate = vi.fn(), onModels = vi.fn();
    const health = [{engine: "Godot", details: "", modelFound: false, sourceFound: true,
      runtimeFound: false, native: { size: 1024, names: ["Argos"] }}];
    render(<AppTitlebar visual={defaultVisual} health={health} version="1.1.0" page="Biblioteca"
      compact onNavigate={vi.fn()} onModels={onModels} onEngineUpdate={onEngineUpdate}
      onAbout={vi.fn()} onUpdate={vi.fn()} onMinimize={vi.fn()} onMaximize={vi.fn()}
      onClose={vi.fn()} onDrag={vi.fn()}/>);
    fireEvent.click(screen.getByRole("button", {name: "Status dos motores"}));
    fireEvent.click(screen.getByText("Instalar motor"));
    expect(onEngineUpdate).toHaveBeenCalledWith("Godot");
    expect(onModels).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});
