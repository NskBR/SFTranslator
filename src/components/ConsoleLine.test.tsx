import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ConsoleLine } from "./ConsoleLine";

afterEach(cleanup);
it.each([
  ["output", "[TRAD] en -> zh | Hold: Pack shelf => 按住: 包装架", "按住: 包装架"],
  ["translation", "OK TRAD: 'Hi' -> 'Oi'", "'Oi'"],
])("destaca somente o resultado de %s", (kind, text, result) => {
  const { container } = render(<ConsoleLine line={{ kind, text }} />);
  expect(container.querySelector(".translated-value")?.textContent).toBe(result);
  expect(container.querySelector("p > span")?.textContent).toBe(text);
});
it.each([
  ["output", "[Fatal  : BepInEx] Unable to start", true],
  ["output", "[Error  : Unity] Falha", true],
  ["diagnosis", "Saída inesperada", true],
  ["error", "Arquivo ausente", true],
  ["error", "[Info : Unity] Iniciando", false],
  ["system", "Servidor local online", false],
  ["output", "[TRAD] en -> zh | Error => Error", false],
])("classifica %s %s", (kind, text, error) => {
  const { container } = render(<ConsoleLine line={{ kind, text }} />);
  expect(!!container.querySelector("p.error")).toBe(error);
  expect(container.querySelector(".translated-value")).toBeNull();
});

it.each([
  ["error", "[Info   : BepInEx] Ready", "info"],
  ["output", "17:59:39 [INFO] Iniciando", "info"],
  ["output", "Info: Modelo carregado", "info"],
  ["system", "Aguardando o jogo", "neutral"],
  ["output", "[TRAD] en -> pb | Info: name => Informação: nome", "translation"],
])("separa INFO de texto comum em %s %s", (kind, text, expected) => {
  const { container } = render(<ConsoleLine line={{ kind, text }} />);
  expect(container.querySelector("p")?.className).toBe(expected);
});
