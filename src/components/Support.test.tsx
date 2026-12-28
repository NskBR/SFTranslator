import { it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { Feedback } from "./Feedback";
import { SessionTabs } from "./SessionTabs";
import { SessionPage } from "../pages/UtilityPages";
import { enginePresentation, isTestOnlyGame } from "../engines";
import type { Game } from "../types";
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => undefined),
}));
afterEach(cleanup);
const game = {
  id: "one",
  name: "Jogo A",
  sourceLanguage: "en",
  targetLanguage: "pb",
  engine: "Unity",
} as Game;
it("routes game tabs separately and filters the selected log", () => {
  const other = { ...game, id: "two", name: "Jogo B" };
  const select = vi.fn();
  render(
    <>
      <SessionTabs
        selected="one"
        tabs={[
          { game, running: true },
          { game: other, running: false },
        ]}
        select={select}
      />
      <SessionPage
        game={game}
        running
        lines={[
          { kind: "system", text: "Inicializando" },
          { kind: "error", text: "Erro de rede" },
        ]}
        onStop={vi.fn()}
        onRestart={vi.fn()}
        onFixApplied={vi.fn()}
      />
    </>,
  );
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "erro" },
  });
  expect(screen.queryByText("Inicializando")).toBeNull();
  expect(screen.getByText("Erro de rede")).toBeTruthy();
  fireEvent.click(screen.getByText("Jogo B"));
  expect(select).toHaveBeenCalledWith(other);
});
it("stores reports only locally and rejects more than three screenshots", async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = vi.fn();
  const close = vi.fn();
  render(<Feedback notify={vi.fn()} close={close} />);
  fireEvent.click(screen.getByText("Tradução"));
  const field = screen.getByLabelText("Descrição");
  fireEvent.paste(field, {
    clipboardData: {
      files: Array(4).fill(new File(["a"], "a.png", { type: "image/png" })),
    },
  });
  expect(screen.getByRole("alert").textContent).toContain("três");
  fireEvent.change(field, { target: { value: "Teste" } });
  fireEvent.paste(field, {
    clipboardData: { files: [new File(["a"], "a.png", { type: "image/png" })] },
  });
  await screen.findByLabelText("Remover captura 1");
  fireEvent.click(screen.getByText("Salvar relato"));
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(invoke).toHaveBeenCalledWith("store_report", {
    category: "Tradução",
    description: "Teste",
    console: "",
    images: ["data:image/png;base64,YQ=="],
  });
});


import {LibraryAlerts,libraryAlerts} from "./LibraryAlerts";
it("shows one alert per missing executable and removes resolved items",()=>{
 const second={...game,id:"second",name:"Jogo B",iconData:"/jogo-b.png"};
 const missing={missing:true,ready:false,bytes:0,installable:true};
 const checks=[{...missing,id:game.id},{...missing,id:second.id}];
 const locate=vi.fn();
 const props={locate,install:vi.fn(),recheck:async()=>{}};
 const view=render(<LibraryAlerts {...props} items={libraryAlerts([game,second],checks,[])}/>);
 expect(locate).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Notificações (2)"}));
 expect(document.querySelectorAll(".library-alerts .alert-art")).toHaveLength(2);
 expect(document.querySelector(".library-alerts .alert-art img[src='/jogo-b.png']")).toBeTruthy();
 fireEvent.click(screen.getAllByText("Localizar .exe")[1]);
 expect(locate).toHaveBeenCalledWith(second);
 view.rerender(<LibraryAlerts {...props} items={libraryAlerts([game,second],[checks[0],{...checks[1],ready:true,missing:false}],[])}/>);
 expect(screen.getByRole("button",{name:"Notificações (1)"})).toBeTruthy();
});

it("offers new sessions without duplicating running games or the library navigation",()=>{
 const launch=vi.fn(),close=vi.fn();
 const other={...game,id:"two",name:"Jogo B"};
 render(<SessionTabs tabs={[{game,running:true},{game:other,running:false}]} games={[game,other]} select={vi.fn()} launch={launch} close={close}/>);
 expect(screen.queryByRole("button",{name:"Biblioteca"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Nova sessão"}));
 expect(screen.queryByRole("option",{name:/Jogo A/})).toBeNull();
 fireEvent.click(screen.getByRole("option",{name:/Jogo B/}));
 expect(launch).toHaveBeenCalledWith(other);
 fireEvent.click(screen.getByRole("button",{name:"Fechar aba de Jogo B"}));
 expect(close).toHaveBeenCalledWith("two");
});

it("filters new sessions by engine without launching until a game is chosen", () => {
  const launch = vi.fn();
  const other = { ...game, id: "two", name: "Jogo B", engine: "Unreal" } as Game;
  render(<SessionTabs tabs={[]} games={[game, other]} select={vi.fn()} launch={launch} />);
  fireEvent.click(screen.getByRole("button", {name:"Nova sessão"}));
  expect(screen.getAllByRole("option")).toHaveLength(2);
  expect(screen.getByRole("button", {name:"Unity"}).textContent).toBe("Unity1");
  expect(screen.getByRole("button", {name:"Ren'Py"}).textContent).toBe("Ren'Py0");
  fireEvent.click(screen.getByRole("button", {name:"RPG Maker"}));
  expect(screen.getByText("Nenhum jogo disponível")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name:"Unreal"}));
  expect(screen.getAllByRole("option")).toHaveLength(1);
  expect(screen.getByRole("option").textContent).toBe("Jogo B");
  expect(launch).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("listbox"), {key:"ArrowRight"});
  expect(screen.getByRole("button",{name:"Godot"}).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("Nenhum jogo disponível")).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("listbox"), {key:"ArrowRight"});
  expect(screen.getByRole("button",{name:"Todos"}).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button",{name:"Todos"}));
  fireEvent.click(screen.getByRole("option",{name:/Jogo B/}));
  expect(launch).toHaveBeenCalledWith(other);
});

it("keeps every engine visible even with an empty library", () => {
  render(<SessionTabs tabs={[]} games={[]} select={vi.fn()} launch={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", {name:"Nova sessão"}));
  for (const name of ["Todos","Unity","Unreal","RPG Maker","Ren'Py","Godot"]) {
    expect(screen.getByRole("button",{name}).textContent).toBe(name+"0");
  }
});

it("dismisses only the current console notice and can reopen it without losing the log",()=>{
 const diagnosis={kind:"diagnosis" as const,text:"Falha de exemplo"};
 const dismiss=vi.fn();
 const props={game,running:false,lines:[diagnosis],onStop:vi.fn(),onRestart:vi.fn(),onFixApplied:vi.fn(),onDismissDiagnosis:dismiss};
 const {rerender}=render(<SessionPage {...props}/>);
 fireEvent.click(screen.getByRole("button",{name:"Fechar aviso"}));
 expect(dismiss.mock.calls[0][0]).toBe(diagnosis);
 rerender(<SessionPage {...props} dismissedDiagnosis={diagnosis}/>);
 expect(screen.queryByRole("alert")).toBeNull();
 expect(screen.getByText(diagnosis.text)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Ver aviso"}));
 expect(dismiss).toHaveBeenLastCalledWith();
 rerender(<SessionPage {...props} dismissedDiagnosis={diagnosis} lines={[diagnosis,{...diagnosis}]}/>);
 expect(screen.getByRole("alert")).toBeTruthy();
});

it("offers translation for compatible Godot games without test registration", () => {
  expect(enginePresentation("Godot").translationAvailable).toBe(true);
  for (const runtime of ["3.5.2 · PCK externo", "3.6.2 · PCK externo", "4.7.2 · PCK integrado"]) {
    expect(isTestOnlyGame({ ...game, engine: "Godot", runtime })).toBe(false);
  }
});
