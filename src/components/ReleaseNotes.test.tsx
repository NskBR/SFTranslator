import { afterEach, it, expect, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  ReleaseNotes,
  ReleaseNotesSettings,
  releaseHistory,
} from "./ReleaseNotes";
afterEach(() => {
  cleanup();
  localStorage.clear();
});
it("opens history inline without changing the startup preference", () => {
  localStorage.setItem("sftranslator-show-release-notes", "false");
  render(
    <>
      <ReleaseNotesSettings version="1.0.2" />
      <ReleaseNotes version="1.0.2" />
    </>,
  );
  const current = screen.getByRole("region", { name: "Notas da versão 1.0.2" });
  const heading = current.querySelector("summary")!;
  expect(heading.parentElement?.hasAttribute("open")).toBe(true);
  fireEvent.click(heading);
  expect(heading.parentElement?.hasAttribute("open")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Versão 1.0.1" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(
    screen.getByRole("region", { name: "Notas da versão 1.0.1" }).textContent,
  ).toContain("Unity");
  expect(localStorage.getItem("sftranslator-release-seen")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(localStorage.getItem("sftranslator-show-release-notes")).toBe("true");
});
it("shows notes once per installed version, and lists versions in numeric descending order", () => {
  expect(releaseHistory[0].version).toBe("1.1.1");
  expect(releaseHistory[0].text).toContain("Godot");
  const first = render(<ReleaseNotes version="1.0.2" />);
  expect(screen.getByRole("dialog").textContent).toContain("Unreal Engine");
  fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
  first.unmount();
  render(<ReleaseNotes version="1.0.2" />);
  expect(screen.queryByRole("dialog")).toBeNull();
});
