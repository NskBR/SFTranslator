import type {
  DownloadTask,
  EngineHealth,
  Game,
  TranslationModel,
} from "../types";

export function engineModelStatus(
  health: EngineHealth[],
  games: Game[],
  models: TranslationModel[],
  tasks: DownloadTask[],
) {
  const pairs = new Map(models.map((m) => [m.fromCode + "-" + m.toCode, m]));
  const errors = new Set(
    tasks
      .filter((t) => t.status === "erro" && !t.modelId.startsWith("native/"))
      .map((t) => t.modelId),
  );
  const failed = (m: TranslationModel) =>
    !m.installed && (m.failed || errors.has(m.id));
  return health.map((item) => {
    const required = new Set<string>();
    for (const g of games) {
      if (g.engine !== item.engine || !g.sourceLanguage || !g.targetLanguage)
        continue;
      const via = g.intermediateLanguage || "en";
      if (g.flowMode === "chain") {
        required.add(g.sourceLanguage + "-" + via);
        required.add(via + "-" + g.targetLanguage);
      } else required.add(g.sourceLanguage + "-" + g.targetLanguage);
    }
    if (!required.size) {
      const broken = item.modelFound ? [] : models.filter(failed);
      return {
        ...item,
        modelError: broken.length > 0,
        missingModels: broken.map((m) => m.id),
      };
    }
    const missingModels: string[] = [];
    let modelError = false;
    for (const pair of required) {
      const model = pairs.get(pair);
      if (model?.installed) continue;
      if (!model || failed(model)) modelError = true;
      missingModels.push(model?.id ?? pair);
    }
    return {
      ...item,
      modelError,
      missingModels,
      modelFound: !missingModels.length,
    };
  });
}
