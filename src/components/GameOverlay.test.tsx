import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OverlayView, type Snapshot } from "./GameOverlay";

afterEach(cleanup);
const data: Snapshot = {
  name: "Teste",
  engine: "Godot",
  flow: "EN → PB",
  key: "F8",
  open: true,
  words: 23,
  failed: 1,
  latency: null,
  warning: false,
  pins: {
    text: false,
    metrics: false,
    large: false,
  },
  history: [["Hello", "Olá"]],
};
it("fixa apenas o painel escolhido e fecha pelo botão", () => {
  const change = vi.fn();
  const view = render(<OverlayView data={data} change={change} />);
  fireEvent.click(screen.getByRole("switch", { name: "Últimas 8 traduções" }));
  const pins = { ...data.pins, text: true };
  expect(change).toHaveBeenCalledWith({ pins });
  fireEvent.click(screen.getByLabelText("Fechar menu"));
  expect(change).toHaveBeenLastCalledWith({ close: true });
  view.rerender(
    <OverlayView data={{ ...data, open: false, pins }} change={change} />,
  );
  expect(screen.getByText("Olá")).toBeTruthy();
  expect(screen.queryByText("EN → PB")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});
it("mostra o histórico e ajustes sem depender do XUnity", () => {
  const change = vi.fn();
  render(<OverlayView data={{ ...data, warning: true }} change={change} />);
  expect(screen.getByRole("alert").textContent).toContain("idioma");
  fireEvent.click(screen.getByText("Histórico"));
  expect(screen.getByText("Hello")).toBeTruthy();
  expect(screen.getByText("Olá")).toBeTruthy();
  fireEvent.click(screen.getByText("Ajustes"));
  fireEvent.click(screen.getByRole("switch", { name: "Ampliar tradução" }));
  expect(change).toHaveBeenCalledWith({ pins: { ...data.pins, large: true } });
});

it("mostra os painéis no menu, com fluxo automático e oito entradas", () => {
  const change = vi.fn();
  const history = Array.from({ length: 10 }, (_, i): [string, string] => [
    "key" + i,
    "texto" + i,
  ]);
  render(
    <OverlayView
      data={{
        ...data,
        engine: "Unity",
        history,
        pins: { ...data.pins, text: true, metrics: true },
      }}
      change={change}
    />,
  );
  expect(
    screen.getByLabelText("Traduções recentes").querySelectorAll("p"),
  ).toHaveLength(8);
  expect(screen.queryByText("texto8")).toBeNull();
  expect(screen.getByLabelText("Métricas").textContent).toContain("EN → PB");
  expect(screen.queryByRole("switch", { name: "Idiomas" })).toBeNull();
  fireEvent.click(screen.getByText("Alternar original e tradução"));
  expect(change).toHaveBeenCalledWith({ original: true });
});

it("arrasta o painel, guarda a posição e restaura o padrão", () => {
  const view = render(
    <OverlayView
      data={{ ...data, pins: { ...data.pins, metrics: true } }}
      change={vi.fn()}
    />,
  );
  const el = screen.getByLabelText("Métricas").parentElement!;
  vi.stubGlobal("PointerEvent", MouseEvent);
  el.setPointerCapture = vi.fn();
  try {
    fireEvent.pointerDown(el, { button: 0, clientX: 10, clientY: 20 });
    fireEvent.pointerMove(el, { clientX: 150, clientY: 220 });
    expect(el.style.left).toBe("140px");
    expect(el.style.top).toBe("200px");
    fireEvent.lostPointerCapture(el);
    expect(localStorage.getItem("sft.hud.metrics")).not.toBeNull();
    fireEvent.click(screen.getByText("Ajustes"));
    fireEvent.click(screen.getByText("Restaurar posições dos painéis"));
    expect(localStorage.getItem("sft.hud.metrics")).toBeNull();
    expect(
      view.container.querySelector<HTMLElement>(".sft-float-metrics")?.style
        .left,
    ).toBe("14px");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("ajusta os fundos separadamente, preserva os valores ao reabrir e restaura o padrão", () => {
  const props = {
    data: { ...data, pins: { ...data.pins, metrics: true, text: true } },
    change: vi.fn(),
  };
  const view = render(<OverlayView {...props} />);
  fireEvent.click(screen.getByText("Ajustes"));
  for (const [label, amount] of [
    ["Menu", "60"],
    ["Métricas", "0"],
    ["Traduções", "85"],
  ]) {
    fireEvent.change(
      screen.getByRole("slider", { name: "Opacidade · " + label }),
      { target: { value: amount } },
    );
  }
  const opacity = (label: string) =>
    screen.getByLabelText(label).style.getPropertyValue("--sft-opacity");
  expect(opacity("SFTranslator")).toBe("60%");
  expect(opacity("Métricas")).toBe("0%");
  expect(opacity("Traduções recentes")).toBe("85%");
  view.unmount();
  render(<OverlayView {...props} />);
  expect(opacity("Traduções recentes")).toBe("85%");
  fireEvent.click(screen.getByText("Ajustes"));
  fireEvent.click(screen.getByText("Restaurar opacidade"));
  expect(opacity("Métricas")).toBe("97%");
  localStorage.removeItem("sft.hud.opacity");
});
