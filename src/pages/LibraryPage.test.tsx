import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { screenshotGames as games } from "../demo/screenshotData";
import { useNewGames } from "../hooks/useNewGames";
import { LibraryPage } from "./LibraryPage";

beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  ),
);
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
function library(onRescan?: () => void, onRemoveMany?: (items:typeof games)=>Promise<boolean>, missingIds = new Set([games[0].id])) {
  const noop = vi.fn(),
    onLocate = vi.fn(),
    onConsole = vi.fn(),
    onLaunch = vi.fn();
  function Library() {
    const { newIds, markSeen } = useNewGames();
    return (
      <LibraryPage
        newIds={newIds}
        onSeen={markSeen}
        games={games}
        notify={noop}
        hasGames
        engineNames={[]}
        engineAvailability={{}}
        filter="Todos"
        setFilter={noop}
        sort={{ key: "name", direction: "asc" }}
        setSort={noop}
        view="list"
        onViewChange={noop}
        query=""
        setQuery={noop}
        onAddGame={noop}
        onScanFolder={noop}
        onRescan={onRescan}
        onSelect={noop}
        onLaunch={onLaunch}
        onStop={noop}
        onDelete={noop}
        onRemoveMany={onRemoveMany}
        activeGameIds={[games[1].id]}
        onConsole={onConsole}
        missingIds={missingIds}
        onLocate={onLocate}
      />
    );
  }
  render(<Library />);
  return { onLocate, onConsole, onLaunch };
}
function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

it("routes recent games to their session and excludes missing executables", () => {
  const { onLocate, onConsole, onLaunch } = library();
  expect(
    screen.queryByRole("button", { name: "Continuar To the Moon" }),
  ).toBeNull();
  click("Localizar");
  expect(onLocate).toHaveBeenCalledWith(games[0]);
  click("Retomar sessão de Hollow Knight");
  expect(onConsole).toHaveBeenCalledWith(games[1]);
  expect(onLaunch).not.toHaveBeenCalled();
  click("Continuar Stray");
  expect(onLaunch).toHaveBeenCalledWith(games[2]);
});
it("retains favorites, collapses recent games and filters pending titles", () => {
  library();
  click("Favoritar Stray");
  click("Continuar jogando");
  cleanup();
  library();
  expect(screen.queryByRole("button", { name: "Continuar Stray" })).toBeNull();
  click(/Favoritos 1/);
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.getByText("Stray")).toBeTruthy();
  click(/Pendentes 3/);
  expect(screen.getAllByRole("article")).toHaveLength(3);
});

it("keeps the same recent games above every category, including empty favorites", () => {
  library();
  for (const name of [
    /Favoritos 0/,
    /Instalados 1/,
    /Pendentes 3/,
    /Todos 4/,
  ]) {
    click(name);
    expect(
      screen.getByRole("button", { name: "Retomar sessão de Hollow Knight" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Continuar Stray" }),
    ).toBeTruthy();
  }
});

it("offers a rescan only for a configured folder", () => {
  library();
  click("Adicionar jogo");
  expect(screen.queryByText("Escanear novamente")).toBeNull();
  cleanup();
  const rescan = vi.fn();
  library(rescan);
  click("Adicionar jogo");
  click("Escanear novamente");
  expect(rescan).toHaveBeenCalledOnce();
});

it("pins scanned games until seen, preserving the current target and remaining badges across remounts", () => {
  const hook = renderHook(useNewGames);
  act(() => hook.result.current.markImported(games.slice(2)));
  hook.unmount();
  library();
  const rows = () => screen.getAllByRole("article");
  expect(screen.getAllByText("NOVO")).toHaveLength(2);
  expect(rows()[0].textContent).toContain("Stray");
  fireEvent.pointerMove(rows()[0]);
  expect(screen.getAllByText("NOVO")).toHaveLength(1);
  expect(rows()[0].textContent).toContain("Stray");
  fireEvent.pointerLeave(rows()[0]);
  expect(rows()[0].textContent).toContain("OMORI");
  cleanup();
  library();
  expect(screen.getAllByText("NOVO")).toHaveLength(1);
  expect(rows()[0].textContent).toContain("OMORI");
  fireEvent.pointerMove(rows()[0]);
  fireEvent.pointerLeave(rows()[0]);
  expect(screen.queryByText("NOVO")).toBeNull();
  expect(rows()[0].textContent).toContain("To the Moon");
});

function picked() {
  return screen.getAllByRole("article").filter(card=>card.hasAttribute("data-picked"));
}
it("selects visible games via Ctrl+A without hijacking the search input", () => {
  const remove = vi.fn().mockResolvedValue(false);
  library(undefined, remove);
  fireEvent.keyDown(screen.getByLabelText("Buscar na biblioteca"), {key:"a", ctrlKey:true});
  expect(picked()).toHaveLength(0);
  fireEvent.keyDown(window, {key:"a",ctrlKey:true});
  expect(picked()).toHaveLength(games.length);
  click("Selecionar jogos");
  expect(screen.getByRole("button",{name:/Remover da biblioteca/}).hasAttribute("disabled")).toBe(true);
  click(/Desmarcar todos/);
  expect(picked()).toHaveLength(0);
  click("Favoritar Stray");
  click(/Favoritos 1/);
  fireEvent.keyDown(window,{key:"a",ctrlKey:true});
  fireEvent.keyDown(window,{key:"Delete"});
  expect(remove).toHaveBeenCalledWith([games[2]]);
});
it("supports single, Ctrl, Shift, Escape and right-click selection like SFDownloader", () => {
  const remove = vi.fn().mockResolvedValue(false);
  const {onLaunch}=library(undefined,remove);
  const cards=screen.getAllByRole("article");
  fireEvent.click(cards[0]);
  expect(cards[0].dataset.picked).toBe("single");
  fireEvent.click(cards[2],{shiftKey:true});
  expect(picked()).toHaveLength(3);
  fireEvent.keyDown(window,{key:"Escape"});
  expect(picked()).toHaveLength(0);
  fireEvent.click(cards[2]);
  fireEvent.click(cards[0],{ctrlKey:true});
  expect(cards[0].dataset.picked).toBe("multi");
  fireEvent.contextMenu(cards[0]);
  expect(picked()).toHaveLength(2);
  click(/Remover da biblioteca/);
  expect(remove).toHaveBeenCalledWith([games[0],games[2]]);
  expect(onLaunch).not.toHaveBeenCalled();
  fireEvent.click(cards[0],{ctrlKey:true});
  expect(picked()).toEqual([cards[2]]);
  fireEvent.contextMenu(cards[1]);
  expect(picked()).toEqual([cards[1]]);
});

it("distinguishes a running game from an installed game", () => {
  library(undefined, undefined, new Set());
  expect(screen.getByText("Em execução").querySelector(".dot.running")).toBeTruthy();
  expect(screen.getAllByText("Instalado")[0].querySelector(".dot.installed")).toBeTruthy();
});
