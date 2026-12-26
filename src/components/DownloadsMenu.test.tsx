import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DownloadsMenu } from "./DownloadsMenu";
afterEach(cleanup);
it("shows live progress, completion and errors without navigating", () => {
  const onModels = vi.fn();
  const task = {
    id: "1",
    modelId: "en-pb",
    name: "English → Portuguese",
    status: "baixando" as const,
    detail: "Baixando… 30%",
    progress: 30,
  };
  const { rerender } = render(
    <DownloadsMenu
      tasks={[task]}
      onCancel={vi.fn()}
      onRetry={vi.fn()}
      onClearHistory={vi.fn()}
      onModels={onModels}
    />,
  );
  const trigger = screen.getByRole("button", { name: "Downloads" });
  expect(trigger.textContent).toBe("1");
  fireEvent.click(trigger);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
    "30",
  );
  rerender(
    <DownloadsMenu
      tasks={[
        { ...task, status: "concluído", progress: 100, detail: "Instalado" },
        { ...task, id: "2", status: "erro", detail: "Falha de rede" },
      ]}
      onCancel={vi.fn()}
      onRetry={vi.fn()}
      onClearHistory={vi.fn()}
      onModels={onModels}
    />,
  );
  expect(screen.getByText("Instalado")).toBeTruthy();
  expect(screen.getByText("Falha de rede")).toBeTruthy();
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(trigger.textContent).toBe("");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
  expect(onModels).not.toHaveBeenCalled();
});
it("closes outside and offers a link to models when empty", () => {
  const onModels = vi.fn();
  render(
    <DownloadsMenu
      tasks={[]}
      onCancel={vi.fn()}
      onRetry={vi.fn()}
      onClearHistory={vi.fn()}
      onModels={onModels}
    />,
  );
  const button = screen.getByRole("button", { name: "Downloads" });
  fireEvent.click(button);
  expect(screen.getByText("Nenhum download nesta sessão.")).toBeTruthy();
  fireEvent.pointerDown(document.body);
  expect(button.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(button);
  fireEvent.click(screen.getByText("Ver modelos"));
  expect(onModels).toHaveBeenCalledOnce();
});

it("keeps the dropdown and live progress visible after clearing history", () => {
  const clear = vi.fn();
  const active = {
    id: "1",
    modelId: "en-pb",
    name: "EN → PB",
    status: "baixando" as const,
    detail: "Baixando",
    progress: 30,
  };
  const props = {
    onCancel: vi.fn(),
    onRetry: vi.fn(),
    onModels: vi.fn(),
    onClearHistory: clear,
  };
  const { rerender } = render(
    <DownloadsMenu
      {...props}
      tasks={[
        active,
        { ...active, id: "2", status: "concluído", detail: "Instalado" },
        { ...active, id: "3", status: "erro", detail: "Falha" },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Downloads" }));
  fireEvent.click(screen.getByRole("button", { name: "Limpar histórico" }));
  expect(clear).toHaveBeenCalledOnce();
  rerender(<DownloadsMenu {...props} tasks={[{ ...active, progress: 65 }]} />);
  expect(screen.queryByText("Limpar histórico")).toBeNull();
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
    "65",
  );
});

it("routes cancel and retry to the correct task and protects installation", () => {
  const cancel = vi.fn(),
    retry = vi.fn();
  const task = {
    id: "1",
    modelId: "en-pb",
    name: "EN → PB",
    status: "baixando" as const,
    detail: "Baixando",
    progress: 30,
  };
  const failed = {
    ...task,
    id: "2",
    modelId: "ja-en",
    name: "JA → EN",
    status: "erro" as const,
  };
  const installing = {
    ...task,
    id: "3",
    name: "FR → EN",
    modelId: "fr-en",
    progress: 100,
  };
  render(
    <DownloadsMenu
      tasks={[failed, task, installing]}
      onModels={vi.fn()}
      onClearHistory={vi.fn()}
      onCancel={cancel}
      onRetry={retry}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Downloads" }));
  fireEvent.click(screen.getByRole("button", { name: /Cancelar download/ }));
  expect(cancel).toHaveBeenCalledWith(task);
  fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
  expect(retry).toHaveBeenCalledWith(failed);
  expect(screen.getAllByRole("progressbar")).toHaveLength(2);
});
