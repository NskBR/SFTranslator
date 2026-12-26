import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { ThemeGallery } from "./ThemeGallery";
import { themePresets, initialSettings } from "./presets";
import {
  officialPreview,
  officialGroups,
  officialPalette,
} from "./officialCatalog";
import manifest from "../../src-tauri/src/themes/official_manifest.json";
afterEach(cleanup);

it("keeps the active preset featured and separates dark and light options", () => {
  const select = vi.fn();
  render(
    <ThemeGallery
      settings={{ ...initialSettings, theme: "light-lilac" }}
      select={select}
      reset={vi.fn()}
      classic={vi.fn()}
      customize={vi.fn()}
      rgb={vi.fn()}
    />,
  );
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const count = () =>
    document.querySelectorAll(".preset-cards .theme-tile").length;
  expect(count()).toBe(5);
  expect(
    screen
      .getByRole("button", { name: "Flor de lavanda" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  click("Escuros");
  expect(count()).toBe(15);
  click("Rosa e Carvão");
  expect(select).toHaveBeenCalledWith("rose-coal");
  click("Claros");
  expect(count()).toBe(15);
  expect(screen.queryByRole("button", { name: "Rosa e Carvão" })).toBeNull();
  click("Todos");
  expect(count()).toBe(themePresets.length + 1);
});
it("provides preview images and palettes for all official wallpapers", () => {
  const ids = manifest
    .filter(
      (item) => !item.id.endsWith("-medium") && !item.id.endsWith("-compact"),
    )
    .map((item) => item.id);
  expect(ids.sort()).toEqual(
    officialGroups.flatMap((group) => group.variants.map((v) => v.id)).sort(),
  );
  for (const id of ids) {
    expect(officialPreview(id), id).toBeTruthy();
    expect(officialPalette(id)?.accent, id).toMatch(/^#[0-9a-f]{6}$/i);
  }
});
