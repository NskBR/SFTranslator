import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  renderHook,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { EngineManager as Manager } from "./EngineManager";
import { useEngineCatalog } from "../hooks/useEngineCatalog";
function EngineManager(
  props: Omit<React.ComponentProps<typeof Manager>, "catalog">,
) {
  const catalog = useEngineCatalog();
  return <Manager {...props} catalog={catalog} />;
}
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("./UtilityPages", () => ({ ReportFolder: () => null }));
vi.mock("../components/ui/AppNotice", () => ({
  showNotice: vi.fn(async () => true),
}));
const health = [
  {
    engine: "Godot",
    sourceFound: true,
    runtimeFound: true,
    modelFound: true,
    details: "",
  },
];
const local = {
  id: "godot",
  engine: "Godot",
  version: "1.0.0",
  bundled: "1.0.0",
  size: 1024,
};
const update = { ...local, available: "1.0.1", update: true };
const installed = {
  ...update,
  installed: true,
  version: "1.0.1",
  update: false,
  previous: "1.0.0",
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("keeps offline diagnostics and the integrated version on network failure", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce([local])
    .mockRejectedValueOnce("offline");
  render(<EngineManager health={health} games={[]} running={false} />);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "indisponível",
  );
  expect(screen.getByText("Integrada")).toBeTruthy();
  expect(screen.queryByText("Baixar módulo")).toBeNull();
});
it("blocks changes during sessions and requests a fresh copy on reinstall", async () => {
  const api = vi
    .mocked(invoke)
    .mockResolvedValueOnce([local])
    .mockResolvedValueOnce([update])
    .mockResolvedValue([installed]);
  const view = render(
    <EngineManager
      focus={{ engine: "Godot" }}
      health={health}
      games={[]}
      running
    />,
  );
  const button = await screen.findByText("Atualizar para 1.0.1");
  expect(button.closest("[data-highlighted=true]")).toBeTruthy();
  expect(api).toHaveBeenCalledTimes(2);
  expect(button.hasAttribute("disabled")).toBe(true);
  view.rerender(<EngineManager health={health} games={[]} running={false} />);
  fireEvent.click(button);
  fireEvent.click(await screen.findByText("Reinstalar"));
  await waitFor(() =>
    expect(api).toHaveBeenLastCalledWith("engine_modules", {
      action: "repair",
      id: "godot",
    }),
  );
  expect(api).toHaveBeenCalledWith("engine_modules", {
    action: "install",
    id: "godot",
  });
});

it("offers missing native components independently of the script catalog", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce([local])
    .mockRejectedValueOnce("offline");
  const onInstall = vi.fn();
  const pending = [
    {
      ...health[0],
      runtimeFound: false,
      native: { names: ["MiniSBD", "Argos"], size: 2097152 },
    },
  ];
  const view = render(
    <EngineManager
      health={pending}
      games={[]}
      running={false}
      onInstall={onInstall}
    />,
  );
  await screen.findByRole("alert");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const info = screen.getByRole("button", { name: "Informações de Godot" });
  expect(screen.queryByText(/MiniSBD/)).toBeNull();
  fireEvent.click(info);
  expect(screen.getByText(/MiniSBD .* Argos/)).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  vi.unstubAllGlobals();
  fireEvent.click(screen.getByText("Instalar · 2 MiB"));
  expect(onInstall).toHaveBeenCalledWith("Godot");
  view.rerender(
    <EngineManager
      health={health}
      games={[]}
      running={false}
      onInstall={onInstall}
    />,
  );
  expect(screen.queryByText("Instalar · 2 MiB")).toBeNull();
});

it("shows the engine menu and requires confirmation even when the engine shares all files", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const { showNotice } = await import("../components/ui/AppNotice");
  const report = {
    installed: true,
    exclusive: 0,
    shared: 1024,
    script: 0,
    issues: [],
    retained: ["Argos", "MiniSBD"],
  };
  const api = vi
    .mocked(invoke)
    .mockImplementation(async (cmd) =>
      cmd === "engine_maintenance" ? report : [local],
    );
  vi.mocked(showNotice)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  const refresh = vi.fn(async () => {});
  render(
    <EngineManager
      health={health}
      games={[]}
      running={false}
      onChanged={refresh}
    />,
  );
  await screen.findByText("Verificar atualizações");
  const more = screen.getByRole("button", { name: "Mais opções de Godot" });
  fireEvent.click(more);
  for (const label of [
    "Verificar integridade",
    "Ver espaço ocupado",
    "Reparar motor",
    "Desinstalar motor",
  ])
    expect(screen.getByText(label)).toBeTruthy();
  fireEvent.click(screen.getByText("Desinstalar motor"));
  await waitFor(() =>
    expect(showNotice).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining(
          "0 B. Mantidos para outros motores — Argos, MiniSBD",
        ),
      }),
    ),
  );
  expect(api).not.toHaveBeenCalledWith(
    "engine_maintenance",
    expect.objectContaining({ action: "remove" }),
  );
  fireEvent.click(more);
  fireEvent.click(screen.getByText("Desinstalar motor"));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("engine_maintenance", {
      engine: "Godot",
      action: "remove",
      expected: 0,
    }),
  );
  vi.unstubAllGlobals();
});
it("requests a repair only for a damaged installation", async () => {
  const { maintain } = await import("../components/EngineMenu");
  const { showNotice } = await import("../components/ui/AppNotice");
  vi.mocked(showNotice).mockResolvedValue(true);
  const repair = vi.fn(async () => true);
  const state = {
    installed: true,
    exclusive: 1024,
    shared: 0,
    script: 0,
    retained: [],
    issues: [],
    download: 0,
  };
  vi.mocked(invoke)
    .mockResolvedValueOnce(state)
    .mockResolvedValueOnce({ ...state, issues: ["Argos"], download: 2048 });
  await maintain("Godot", "repair", repair);
  expect(repair).not.toHaveBeenCalled();
  await maintain("Godot", "repair", repair);
  expect(repair).toHaveBeenCalledOnce();
});

it("previews the release before installing and shows the changes lost on rollback", async () => {
  const changelog = [
    { version: update.available, fixes: ["Preserva o ícone."] },
    { version: local.version, additions: ["Primeira versão."] },
  ];
  const api = vi
    .mocked(invoke)
    .mockResolvedValueOnce([local])
    .mockResolvedValueOnce([{ ...update, changelog }])
    .mockResolvedValueOnce([{ ...installed, changelog }])
    .mockResolvedValueOnce([{ ...update, changelog }]);
  render(<EngineManager health={health} games={[]} running={false} />);
  fireEvent.click(await screen.findByText("Ver alterações"));
  expect(screen.getByText("Preserva o ícone.")).toBeTruthy();
  const dialog = document.querySelector("dialog.engine-history")!;
  fireEvent.click(dialog.querySelectorAll("nav button")[1]);
  expect(screen.getByText("Primeira versão.")).toBeTruthy();
  expect(dialog.querySelector(".primary")).toBeNull();
  fireEvent.click(dialog.querySelector("nav button")!);
  expect(api).toHaveBeenCalledTimes(2);
  fireEvent.click(dialog.querySelector(".primary")!);
  await screen.findByText("Reinstalar");
  fireEvent.click(screen.getByText("v1.0.0"));
  expect(screen.getByText("Alterações que deixarão de valer")).toBeTruthy();
  expect(screen.getByText("Preserva o ícone.")).toBeTruthy();
  expect(screen.queryByText("Primeira versão.")).toBeNull();
  expect(api).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByText("Trocar versão"));
  await screen.findByText("Ver alterações");
  expect(api).toHaveBeenLastCalledWith("engine_modules", {
    action: "rollback",
    id: "godot",
  });
});
it("keeps malformed release notes out of the modal", async () => {
  vi.mocked(invoke).mockResolvedValue([
    {
      ...update,
      changelog: [null, { version: update.available, fixes: [{}] }],
    },
  ]);
  render(<EngineManager health={health} games={[]} running />);
  fireEvent.click(await screen.findByText("Ver alterações"));
  expect(
    screen.getByText("Notas indisponíveis para esta versão."),
  ).toBeTruthy();
  expect(
    document
      .querySelector("dialog.engine-history .primary")
      ?.hasAttribute("disabled"),
  ).toBe(true);
});

it("checks one catalog every 20 seconds without installing or overlapping requests", async () => {
  vi.useFakeTimers();
  try {
    let finish!: (modules: unknown[]) => void;
    const api = vi.mocked(invoke)
      .mockResolvedValueOnce([local])
      .mockResolvedValueOnce([local])
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValue([]);
    const { result, unmount } = renderHook(() => useEngineCatalog());
    await act(async () => {});
    await act(() => vi.advanceTimersByTimeAsync(19_999));
    expect(api).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(api).toHaveBeenLastCalledWith("engine_modules", { action: "poll", id: undefined });
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api).toHaveBeenCalledTimes(3);
    await act(async () => { finish([update]); });
    expect(result.current.modules).toEqual([update]);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(result.current.modules).toEqual([update]);
    unmount();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(api.mock.calls.map(([, args]) => (args as {action: string}).action)).toEqual(["list", "auto", "poll", "poll"]);
  } finally {
    vi.useRealTimers();
  }
});

it("focuses the install action when navigating from a missing engine", async () => {
  vi.mocked(invoke).mockResolvedValue([local]);
  render(<EngineManager health={[{...health[0], modelFound: false, runtimeFound: false,
    native: {size: 1048576, names: ["Argos"]}}]} focus={{engine: "Godot"}} games={[]} running={false}/>);
  const install = await screen.findByText(/Instalar · 1 MiB/);
  expect(install.closest("[data-highlighted=true]")).toBeTruthy();
  expect(document.activeElement).toBe(install);
});
