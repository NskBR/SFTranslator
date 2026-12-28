import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OverlayKeys } from "./OverlayKeys";

afterEach(cleanup);
it("substitui os atalhos antigos por uma tecla única e permite restaurar F8", () => {
  const change = vi.fn();
  const { rerender } = render(
    <OverlayKeys value={{ I: "K", R: "G" }} onChange={change} />,
  );
  expect(screen.getByText("F8")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Tecla do menu sobre o jogo"));
  fireEvent.click(screen.getByRole("option", { name: "F9" }));
  expect(change).toHaveBeenCalledWith({ menu: "F9" });
  rerender(<OverlayKeys value={{ menu: "F9" }} onChange={change} />);
  fireEvent.click(screen.getByText("Restaurar F8"));
  expect(change).toHaveBeenLastCalledWith({});
});
