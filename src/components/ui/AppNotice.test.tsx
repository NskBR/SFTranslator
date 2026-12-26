import { afterEach, beforeEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppNotice, showNotice } from "./AppNotice";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);

const install = {
  kind: "install",
  title: "Instalar tradução?",
  message: "Extra Credit",
  action: "Instalar e iniciar",
} as const;

it("requires explicit consent to install and shows queued notices in order", async () => {
  const first = showNotice(install);
  const second = showNotice({ kind: "warning", title: "Erro", message: "Pasta indisponível" });
  render(<AppNotice />);
  expect(screen.getByRole("dialog", { name: install.title })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByText("Cancelar"));
  expect(screen.queryByText("Erro")).toBeNull();
  fireEvent.click(screen.getByText(install.action));
  expect(await first).toBe(true);
  fireEvent.click(screen.getByText("Entendi"));
  expect(await second).toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each(["Cancelar", "Fechar", "Escape"])("rejects destructive actions via %s", async control => {
  const result = showNotice({ ...install, kind: "delete", title: "Excluir?", action: "Excluir" });
  render(<AppNotice />);
  if (control === "Escape") {
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  } else {
    fireEvent.click(screen.getByRole("button", { name: control }));
  }
  expect(await result).toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
});
