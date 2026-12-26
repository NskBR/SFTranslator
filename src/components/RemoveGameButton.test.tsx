import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RemoveGameButton } from "./RemoveGameButton";
afterEach(cleanup);

it.each([true, false])(
  "removes only on explicit confirmation (compact=%s)",
  (compact) => {
    const onConfirm = vi.fn();
    render(
      <RemoveGameButton name="Demo" compact={compact} onConfirm={onConfirm} />,
    );
    const trigger = screen.getByRole("button");
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog").dataset.side).toBe("below");
    expect(document.activeElement).toBe(screen.getByText("Cancelar"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByText("Cancelar"));
    expect(onConfirm).not.toHaveBeenCalled();
    trigger.getBoundingClientRect = () =>
      new DOMRect(400, window.innerHeight - 32, 30, 30);
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog").dataset.side).toBe("above");
    fireEvent.click(screen.getByText("Remover"));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  },
);
