import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {ReleaseNotes,ReleaseNotesSettings,releaseHistory} from './ReleaseNotes';
afterEach(()=>{cleanup();localStorage.clear();});
it('opens a historical release and honors the preference after a new installed version',()=>{
 localStorage.setItem('sftranslator-show-release-notes','false');
 render(<><ReleaseNotesSettings version="1.0.1"/><ReleaseNotes version="1.0.1"/></>);
 expect(screen.queryByRole('dialog')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Versão 1.0.0'}));
 expect(screen.getByRole('dialog')).not.toBeNull();expect(screen.getByRole('dialog').textContent).toContain('Versão 1.0.0');
 fireEvent.click(screen.getByRole('button',{name:'Entendi'}));
 expect(screen.queryByRole('dialog')).toBeNull();expect(localStorage.getItem('sftranslator-release-seen')).toBe('1.0.1');
});
it('shows notes once per installed version, and lists versions in numeric descending order',()=>{
 expect(releaseHistory[0].version).toBe('1.0.1');
 const first=render(<ReleaseNotes version="1.0.1"/>);
 expect(screen.getByRole('dialog')).not.toBeNull();fireEvent.click(screen.getByRole('button',{name:'Entendi'}));first.unmount();
 render(<ReleaseNotes version="1.0.1"/>);expect(screen.queryByRole('dialog')).toBeNull();
});
