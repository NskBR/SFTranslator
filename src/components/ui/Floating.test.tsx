import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { UiSelect } from "./UiSelect";
import { AppTooltip } from "./AppTooltip";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const options = [
  { value: "en", label: "English" },
  { value: "pb", label: "Português" },
];

it("searches without accents and returns focus after choosing by keyboard", () => {
  const change = vi.fn();
  render(
    <dialog open>
      <label>
        Idioma
        <UiSelect
          ariaLabel="Idioma"
          value="en"
          onChange={change}
          options={options}
        />
      </label>
    </dialog>,
  );
  const button = screen.getByRole("button", { name: "Idioma" });
  fireEvent.click(button);
  const search = screen.getByRole("combobox");
  expect(search.closest("dialog")).toBeTruthy();
  fireEvent.change(search, { target: { value: "portugues" } });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  fireEvent.keyDown(search, { key: "Enter" });
  expect(change).toHaveBeenCalledWith("pb");
  expect(document.activeElement).toBe(button);
});

it("dismisses a library list without changing selection", () => {
  const change = vi.fn();
  render(
    <UiSelect
      variant="library"
      ariaLabel="Filtro"
      value="en"
      options={options}
      onChange={change}
    />,
  );
  const button = screen.getByRole("button");
  fireEvent.click(button);
  const list = screen.getByRole("listbox");
  fireEvent.keyDown(list, { key: "ArrowDown" });
  expect(list.getAttribute("aria-activedescendant")).toBe(
    screen.getAllByRole("option")[1].id,
  );
  fireEvent.keyDown(list, { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.click(button);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(change).not.toHaveBeenCalled();
});

it("displays themed tips on hover and keyboard focus, dismissing on escape or blur", () => {
  vi.useFakeTimers();
  render(
    <>
      <AppTooltip />
      <button data-tip="Iniciar jogo">Teste</button>
    </>,
  );
  const button = screen.getByRole("button");
  fireEvent.pointerOver(button);
  act(() => vi.advanceTimersByTime(450));
  expect(screen.getByRole("tooltip").textContent).toBe("Iniciar jogo");
  fireEvent.keyDown(button, { key: "Escape" });
  expect(screen.queryByRole("tooltip")).toBeNull();
  fireEvent.focus(button);
  act(() => vi.advanceTimersByTime(180));
  expect(screen.getByRole("tooltip")).toBeTruthy();
  fireEvent.blur(button);
  expect(screen.queryByRole("tooltip")).toBeNull();
});
