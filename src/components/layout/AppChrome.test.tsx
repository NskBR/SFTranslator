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
