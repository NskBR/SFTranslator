import { expect, it } from "vitest";
import { engineModelStatus } from "./engineModelStatus";
import type { Game, TranslationModel, DownloadTask } from "../types";
const health = ["Unity", "Godot"].map((engine) => ({
  engine,
  modelFound: true,
  runtimeFound: true,
  sourceFound: true,
  details: "",
}));
const games = [
  {
    engine: "Godot",
    sourceLanguage: "ja",
    targetLanguage: "pb",
    flowMode: "chain",
  },
] as Game[];
const models = [
  { id: "ja-en", fromCode: "ja", toCode: "en", installed: true },
  { id: "en-pb", fromCode: "en", toCode: "pb", installed: false },
] as TranslationModel[];
it("finds the missing link even if another model is installed", () => {
  const [unity, godot] = engineModelStatus(health, games, models, []);
  expect(unity.modelFound).toBe(true);
  expect(godot).toMatchObject({
    modelError: false,
    modelFound: false,
    missingModels: ["en-pb"],
  });
});
it("distinguishes a failed model from a missing one and clears errors after installation", () => {
  const errors = [{ modelId: "en-pb", status: "erro" }] as DownloadTask[];
  expect(engineModelStatus(health, games, models, errors)[1].modelError).toBe(
    true,
  );
  expect(
    engineModelStatus(
      health,
      games,
      models.map((m) => ({ ...m, failed: true })),
      [],
    )[1].modelError,
  ).toBe(true);
  expect(
    engineModelStatus(
      health,
      games,
      models.map((m) => ({ ...m, installed: true })),
      errors,
    )[1],
  ).toMatchObject({ modelError: false, modelFound: true });
});
