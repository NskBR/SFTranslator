import { afterEach, beforeEach, it, expect, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { screenshotGames } from "../demo/screenshotData";
import { FolderImport } from "./FolderImport";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {} }));
const api = vi.mocked(invoke);
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  api.mockReset();
});
it("only imports checked paths after confirmation", async () => {
  const games = screenshotGames.slice(0, 2);
  const done = vi.fn();
  api
    .mockResolvedValueOnce({ games, duplicates: 1, inaccessible: 0 })
    .mockResolvedValueOnce([games[1]]);
  render(
    <FolderImport folder="D:/Games" onClose={vi.fn()} onImported={done} />,
  );
  const all = await screen.findByRole("checkbox", { name: /Selecionar todos/ });
  fireEvent.click(all);
  expect(
    screen
      .getByRole("button", { name: "Importar (0)" })
      .hasAttribute("disabled"),
  ).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: games[1].name }));
  expect(api).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Importar (1)" }));
  await waitFor(() => expect(done).toHaveBeenCalledWith([games[1]], 0));
  expect(api).toHaveBeenLastCalledWith("import_scanned_games", {
    executablePaths: [games[1].executablePath],
  });
});
it("cancels only the active scan when closed", async () => {
  api
    .mockReturnValueOnce(new Promise(() => {}))
    .mockResolvedValueOnce(undefined);
  const view = render(
    <FolderImport folder="D:/Games" onClose={vi.fn()} onImported={vi.fn()} />,
  );
  await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
  const { scanId } = api.mock.calls[0][1] as { scanId: string };
  view.unmount();
  expect(api).toHaveBeenLastCalledWith("cancel_games_scan", { scanId });
});
