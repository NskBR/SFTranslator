import { afterEach, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Models } from "./Models";
import { GameDetails } from "./GameConfig";
import type { Game, TranslationModel } from "../types";
afterEach(cleanup);
const game = {
  name: "Demo",
  engine: "Unity",
  id: "demo",
  runtime: "IL2CPP",
  sourceLanguage: "ja",
  targetLanguage: "pb",
  flowMode: "chain",
  executablePath: "Demo.exe",
  modelInstalled: true,
} as Game;
const models = [
  {
    id: "1",
    fromCode: "ja",
    toCode: "en",
    fromName: "Japanese",
    toName: "English",
    installed: true,
  },
  {
    id: "2",
    fromCode: "en",
    toCode: "pb",
    fromName: "English",
    toName: "Português",
    installed: true,
  },
  {
    id: "3",
    fromCode: "fr",
    toCode: "en",
    fromName: "Français",
    toName: "English",
    installed: false,
  },
] as TranslationModel[];
it("shows both models of a chained game and downloads the selected catalog entry", () => {
  const open = vi.fn(),
    download = vi.fn();
  render(
    <Models
      models={models}
      games={[game]}
      onOpenGame={open}
      onDelete={vi.fn()}
      onDownload={download}
    />,
  );
  const usage = screen.getAllByText("1 jogo");
  expect(usage).toHaveLength(2);
  fireEvent.click(usage[0]);
  fireEvent.click(screen.getByText("Demo"));
  expect(open).toHaveBeenCalledWith(game);
  fireEvent.click(screen.getByText("Catálogo"));
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "francais" },
  });
  fireEvent.click(screen.getByText("Baixar"));
  expect(download).toHaveBeenCalledWith(models[2]);
});
it("keeps the translation settings when switching to game details", () => {
  const save = vi.fn();
  render(
    <GameDetails
      game={game}
      models={models}
      experimentalEnabled
      onSave={save}
      onBack={vi.fn()}
      onRemove={vi.fn()}
      onOpenCache={vi.fn()}
      onClearCache={vi.fn()}
    />,
  );
  expect(screen.queryByText("Demo.exe")).toBeNull();
  fireEvent.click(screen.getByText("Detalhes"));
  expect(screen.getByText("Demo.exe")).toBeTruthy();
  fireEvent.click(screen.getByText("Tradução"));
  expect(screen.getByText("JA → EN → PB")).toBeTruthy();
});

it("prioritizes missing pairs from the engine dropdown without starting a download", () => {
  const download = vi.fn();
  render(
    <Models
      models={models.map((m) => ({ ...m, installed: false }))}
      games={[game]}
      focusIds={["1"]}
      onOpenGame={vi.fn()}
      onDelete={vi.fn()}
      onDownload={download}
    />,
  );
  const first = screen.getAllByRole("button", { name: /Baixar / })[0];
  expect(first.getAttribute("aria-label")).toContain("Japanese");
  expect(download).not.toHaveBeenCalled();
  fireEvent.click(first);
  expect(download).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
});
