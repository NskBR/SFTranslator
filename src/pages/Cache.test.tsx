import { afterEach, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { showNotice } from "../components/ui/AppNotice";
import { Cache } from "./Cache";

vi.mock("@tauri-apps/api/core", () => ({invoke:vi.fn()}));
vi.mock("../components/ui/AppNotice", () => ({showNotice:vi.fn()}));
afterEach(()=>{cleanup();vi.resetAllMocks()});

function setup(active:string[] = []) {
  const noop=vi.fn();
  vi.mocked(invoke).mockResolvedValueOnce([{id:"g",name:"Teste",pairs:["en_pb","ja_en_pb"],bytes:1024,files:4}]);
  render(<Cache games={[]} checks={[]} active={active} locate={noop} clear={noop} open={noop} launch={noop}/>);
}
it("opens statistics on demand for preserved caches and keeps unknown failures distinct from zero",async()=>{
  setup();
  const card=await screen.findByRole("button",{name:"Estatísticas de Teste"});
  expect(invoke).toHaveBeenCalledTimes(1);
  vi.mocked(invoke).mockResolvedValueOnce({entries:5,words:7,unique:4,top:[["olá",3]],unreadable:0,translated:7,failed:null});
  fireEvent.click(card);
  expect(await screen.findByText("Sem dados")).toBeTruthy();
  expect(screen.getByText("olá")).toBeTruthy();
  expect(screen.getByText("Fora da biblioteca")).toBeTruthy();
});
it("requires confirmation before deleting all flows and removes only the cache entry",async()=>{
  setup();
  const button=await screen.findByRole("button",{name:"Excluir todo o cache de Teste"});
  vi.mocked(showNotice).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  fireEvent.click(button);
  await waitFor(()=>expect(showNotice).toHaveBeenCalledTimes(1));
  expect(invoke).toHaveBeenCalledTimes(1);
  vi.mocked(invoke).mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
  fireEvent.click(button);
  await screen.findByText(/As traduções salvas aparecerão/);
  expect(invoke).toHaveBeenCalledWith("delete_game_cache",{gameId:"g"});
  expect(invoke).not.toHaveBeenCalledWith("remove_game",expect.anything());
});
it("blocks deletion while playing",async()=>{
  setup(["g"]);
  expect((await screen.findByRole("button",{name:"Excluir todo o cache de Teste"})).hasAttribute("disabled")).toBe(true);
});
