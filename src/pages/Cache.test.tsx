import { afterEach, it, expect, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { showNotice } from "../components/ui/AppNotice";
import { Cache } from "./Cache";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../components/ui/AppNotice", () => ({ showNotice: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function setup(active: string[] = []) {
  const noop = vi.fn();
  vi.mocked(invoke).mockResolvedValueOnce([
    {
      id: "g",
      name: "Teste",
      pairs: ["en_pb", "ja_en_pb"],
      bytes: 1024,
      files: 4,
    },
  ]);
  render(
    <Cache
      games={[]}
      checks={[]}
      active={active}
      locate={noop}
      clear={noop}
      open={noop}
      launch={noop}
    />,
  );
}
it("opens statistics on demand for preserved caches and keeps unknown failures distinct from zero", async () => {
  setup();
  const card = await screen.findByRole("button", {
    name: "Estatísticas de Teste",
  });
  expect(invoke).toHaveBeenCalledTimes(1);
  vi.mocked(invoke).mockResolvedValueOnce({
    entries: 5,
    words: 7,
    unique: 4,
    top: [["olá", 3]],
    unreadable: 0,
    translated: 7,
    failed: null,
  });
  fireEvent.click(card);
  expect(await screen.findByText("Sem dados")).toBeTruthy();
  expect(screen.getByText("olá")).toBeTruthy();
  expect(screen.getByText("Fora da biblioteca")).toBeTruthy();
});
it("requires confirmation before deleting all flows and removes only the cache entry", async () => {
  setup();
  const button = await screen.findByRole("button", {
    name: "Excluir todo o cache de Teste",
  });
  vi.mocked(showNotice)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  fireEvent.click(button);
  await waitFor(() => expect(showNotice).toHaveBeenCalledTimes(1));
  expect(invoke).toHaveBeenCalledTimes(1);
  vi.mocked(invoke).mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
  fireEvent.click(button);
  await screen.findByText(/As traduções salvas aparecerão/);
  expect(invoke).toHaveBeenCalledWith("delete_game_cache", { gameId: "g" });
  expect(invoke).not.toHaveBeenCalledWith("remove_game", expect.anything());
});
it("blocks deletion while playing", async () => {
  setup(["g"]);
  expect(
    (
      await screen.findByRole("button", {
        name: "Excluir todo o cache de Teste",
      })
    ).hasAttribute("disabled"),
  ).toBe(true);
});

it("searches both columns and saves an edit with the previous value", async () => {
  setup();
  await screen.findByRole("button", { name: "Estatísticas de Teste" });
  const row = {
    original: "Hello",
    translation: "Olá",
    file: "translations.json",
    index: 0,
  };
  vi.mocked(invoke).mockResolvedValueOnce([row]);
  fireEvent.click(screen.getByRole("button", { name: "Traduções" }));
  await screen.findByText("Hello");
  fireEvent.change(screen.getByLabelText("Buscar traduções"), {
    target: { value: "ola" },
  });
  fireEvent.click(screen.getByLabelText("Editar Hello"));
  fireEvent.change(screen.getByLabelText("Editar tradução"), {
    target: { value: "Oi" },
  });
  vi.mocked(invoke).mockResolvedValueOnce(undefined);
  fireEvent.click(screen.getByText("Salvar"));
  await screen.findByText("Oi");
  expect(invoke).toHaveBeenCalledWith("center_edit", {
    gameId: "g",
    pair: "en_pb",
    row,
    value: "Oi",
  });
});
it("protects names and separates global terms", async () => {
  setup();
  await screen.findByRole("button", { name: "Estatísticas de Teste" });
  vi.mocked(invoke).mockResolvedValueOnce({});
  fireEvent.click(screen.getByText("Glossário"));
  await screen.findByText(/Nenhuma regra/);
  fireEvent.change(screen.getByLabelText("Termo original"), {
    target: { value: "Alex" },
  });
  fireEvent.click(screen.getByText("Não traduzir"));
  vi.mocked(invoke).mockResolvedValueOnce({ Alex: "Alex" });
  fireEvent.click(screen.getByText("Adicionar"));
  await screen.findByText("Alex");
  expect(invoke).toHaveBeenCalledWith("center_terms", {
    gameId: "g",
    pair: "en_pb",
    global: false,
    changes: { Alex: "Alex" },
  });
  vi.mocked(invoke).mockResolvedValueOnce({});
  fireEvent.click(screen.getByText("Global"));
  await screen.findByText(/Nenhuma regra/);
  expect(invoke).toHaveBeenLastCalledWith("center_terms", {
    gameId: "g",
    pair: "en_pb",
    global: true,
  });
});
it("blocks restoring while playing and asks before replacing a flow", async () => {
  setup(["g"]);
  await screen.findByRole("button", { name: "Estatísticas de Teste" });
  fireEvent.click(screen.getByText("Backup"));
  expect(
    screen
      .getByRole("button", { name: "Restaurar backup" })
      .hasAttribute("disabled"),
  ).toBe(true);
  cleanup();
  setup();
  await screen.findByRole("button", { name: "Estatísticas de Teste" });
  fireEvent.click(screen.getByText("Backup"));
  vi.mocked(showNotice).mockResolvedValueOnce(false);
  fireEvent.click(screen.getByRole("button", { name: "Restaurar backup" }));
  await waitFor(() => expect(showNotice).toHaveBeenCalledOnce());
  expect(invoke).not.toHaveBeenCalledWith("center_backup", expect.anything());
});
