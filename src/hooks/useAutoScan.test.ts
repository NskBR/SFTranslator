import { act, renderHook } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { useAutoScan } from "./useAutoScan";
import { screenshotGames } from "../demo/screenshotData";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {} }));
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});
it("scans only when enabled, filters imported games and pauses during review", async () => {
  vi.useFakeTimers();
  const api = vi.mocked(invoke);
  api.mockResolvedValue({
    games: screenshotGames,
    duplicates: 0,
    inaccessible: 0,
  });
  const tick = async (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const view = renderHook(
    ({ folder, paused }) =>
      useAutoScan(folder, paused, screenshotGames.slice(0, 1)),
    { initialProps: { folder: "", paused: false } },
  );
  await tick(1000);
  expect(api).not.toHaveBeenCalled();
  view.rerender({ folder: "D:/Games", paused: false });
  await tick(1);
  expect(view.result.current?.preview?.games).toEqual(screenshotGames.slice(1));
  await tick(899998);
  expect(api).toHaveBeenCalledTimes(1);
  await tick(1);
  expect(api).toHaveBeenCalledTimes(2);
  view.rerender({ folder: "D:/Games", paused: true });
  await tick(900001);
  expect(api).toHaveBeenCalledTimes(2);
  view.rerender({ folder: "", paused: false });
  await tick(900001);
  expect(view.result.current).toBeUndefined();
  expect(api).toHaveBeenCalledTimes(2);
  view.unmount();
});

const tick = async (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
it("groups real-time changes without polling while idle and closes the watcher", async () => {
  vi.useFakeTimers();
  const api = vi.mocked(invoke);
  api
    .mockResolvedValueOnce("watch-1")
    .mockResolvedValue({ games: [], duplicates: 0, inaccessible: 0 });
  const view = renderHook(() => useAutoScan("D:/Games", false, [], 0, 0));
  await tick(3600000);
  expect(api.mock.calls.map((c) => c[0])).toEqual([
    "watch_games_folder",
    "scan_games_folder",
  ]);
  const { changes } = api.mock.calls[0][1] as {
    changes: { onmessage: (ok: boolean) => void };
  };
  changes.onmessage(true);
  await tick(1500);
  changes.onmessage(true);
  await tick(1999);
  expect(api).toHaveBeenCalledTimes(2);
  await tick(1);
  expect(api).toHaveBeenCalledTimes(3);
  view.unmount();
  expect(api).toHaveBeenLastCalledWith("unwatch_games_folder", {
    id: "watch-1",
  });
});
it("waits for a slow scan to finish before counting the next five seconds", async () => {
  vi.useFakeTimers();
  const api = vi.mocked(invoke);
  api.mockImplementation(
    () =>
      new Promise((resolve) =>
        setTimeout(() => resolve({ games: [] } as never), 8000),
      ),
  );
  const view = renderHook(() => useAutoScan("D:/Games", false, [], 0, 5));
  await tick(12999);
  expect(api).toHaveBeenCalledTimes(1);
  await tick(1);
  expect(api).toHaveBeenCalledTimes(2);
  view.unmount();
});
it("warns and retries after 15 minutes if the monitor fails", async () => {
  vi.useFakeTimers();
  const api = vi.mocked(invoke);
  const warn = vi.fn();
  api
    .mockRejectedValueOnce("unavailable")
    .mockResolvedValueOnce({ games: [] })
    .mockResolvedValueOnce("watch-2")
    .mockResolvedValue({ games: [] });
  const view = renderHook(() => useAutoScan("D:/Games", false, [], 0, 0, warn));
  await tick(899999);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(api).toHaveBeenCalledTimes(2);
  await tick(1);
  expect(api).toHaveBeenCalledTimes(4);
  view.unmount();
});
