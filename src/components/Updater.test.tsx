import {afterEach,it,expect,vi} from 'vitest';
import {renderHook,act,waitFor,cleanup} from '@testing-library/react';
const native=vi.hoisted(()=>{Object.defineProperty(window,'__TAURI_INTERNALS__',{configurable:true,value:{}});return {invoke:vi.fn(),event:null as null|((event:{payload:unknown})=>void)};});
vi.mock('@tauri-apps/api/core',()=>({invoke:native.invoke}));
vi.mock('@tauri-apps/api/app',()=>({getVersion:async()=> '1.0.1'}));
vi.mock('@tauri-apps/api/event',()=>({listen:async(_name:string,callback:typeof native.event)=>{native.event=callback;return()=>{};}}));
import {useUpdater} from './Updater';
afterEach(()=>{cleanup();native.invoke.mockReset();native.event=null;});
it('installs only after native verification reports ready when the user requested download and update',async()=>{
 native.invoke.mockImplementation(async(command:string)=>command==='update_download_status'?{status:'idle'}:command==='check_for_updates'?{available:true,install_supported:true,installer_size:100}:undefined);
 const {result}=renderHook(()=>useUpdater());await waitFor(()=>expect(native.event).not.toBeNull());
 await act(async()=>{await result.current.act('download_update',true);});
 expect(native.invoke.mock.calls.some(call=>call[0]==='install_downloaded_update')).toBe(false);
 await act(async()=>{native.event!({payload:{status:'ready',downloaded_bytes:100,total_bytes:100}});});
 await waitFor(()=>expect(native.invoke).toHaveBeenCalledWith('install_downloaded_update'));
 expect(native.invoke.mock.calls.filter(call=>call[0]==='install_downloaded_update')).toHaveLength(1);
});
it('cancelling clears the request to install automatically',async()=>{
 native.invoke.mockImplementation(async(command:string)=>command==='update_download_status'?{status:'idle'}:command==='check_for_updates'?{available:true,installer_size:100}:undefined);
 const {result}=renderHook(()=>useUpdater());await waitFor(()=>expect(native.event).not.toBeNull());
 await act(async()=>{await result.current.act('download_update',true);await result.current.act('cancel_update_download');});
 await act(async()=>{native.event!({payload:{status:'ready',downloaded_bytes:100,total_bytes:100}});});
 expect(native.invoke.mock.calls.some(call=>call[0]==='install_downloaded_update')).toBe(false);
});
