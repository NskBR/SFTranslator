import { ChevronDown, ChevronRight, Cpu } from "lucide-react";
import type { EngineHealth } from "../../types";
import { EngineLogo } from "../EngineCard";
import { LibraryPopover } from "../LibraryTools";
import "../../styles/engine-status.css";

function status(item: EngineHealth): [string, string, "models"?] {
  if (item.native)
    return ["warn", item.native.size ? "Instalar motor" : "Instalar sem baixar"];
  if (!item.sourceFound || !item.runtimeFound)
    return ["missing", "Falha no motor"];
  if (item.modelError) return ["missing", "Falha no modelo", "models"];
  if (!item.modelFound) return ["warn", "Modelo não instalado", "models"];
  if (item.updateVersion)
    return ["update", "Atualizar · v" + item.updateVersion];
  if (item.development) return ["warn", "Em desenvolvimento"];
  return ["ok", "Pronto para uso"];
}

export function EngineStatusMenu({
  health,
  componentCount = 0,
  onManage,
  onUpdate,
  onModels,
}: {
  health: EngineHealth[];
  componentCount?: number;
  onManage: () => void;
  onUpdate?: (engine: string) => void;
  onModels: (ids: string[]) => void;
}) {
  const count = componentCount + health.filter((item) => item.updateVersion && item.native?.registered !== false).length;
  return (
    <LibraryPopover
      label="Status dos motores"
      align="start"
      triggerClassName="engine-status-trigger"
      trigger={
        <>
          <Cpu size={15} />
          Motores
          {count > 0 && (
            <b
              className="engine-update-badge"
              aria-label={
                count === 1
                  ? "1 atualização disponível"
                  : count + " atualizações disponíveis"
              }
            >
              {count}
            </b>
          )}
          <ChevronDown size={13} />
        </>
      }
    >
      {(close) => (
        <>
          <div className="engine-status-list">
            <header>Status dos motores</header>
            {componentCount > 0 && <button className="engine-status-row" onClick={() => {
              close();
              onUpdate?.("components");
            }}><Cpu size={17}/><span>Dependências</span><span className="engine-status-label"><i className="dot update"/>{componentCount} {componentCount === 1 ? "atualização" : "atualizações"}</span></button>}
            {!health.length && <p role="status">Consultando motores…</p>}
            {health.map((item) => {
              const [tone, label, target] = status(item);
              const models = target === "models";
              const Row = tone === "ok" ? "div" : "button";
              const pairs = item.missingModels
                ?.map((id) => id.toUpperCase().replace("-", " → "))
                .join(", ");
              return (
                <Row
                  key={item.engine}
                  className="engine-status-row"
                  data-tip={
                    models
                      ? "Abrir catálogo de modelos" +
                        (pairs ? " · " + pairs : "")
                      : tone === "update"
                        ? "Ver atualização de " + item.engine
                        : tone === "ok"
                          ? item.details
                          : "Gerenciar motores"
                  }
                  onClick={
                    tone === "ok"
                      ? undefined
                      : () => {
                          close();
                          if (models) onModels(item.missingModels ?? []);
                          else if (onUpdate)
                            onUpdate(item.engine);
                          else onManage();
                        }
                  }
                >
                  <EngineLogo engine={item.engine} />
                  <span>
                    {item.engine === "Unreal" ? "Unreal Engine" : item.engine}
                  </span>
                  <span className="engine-status-label">
                    <i aria-hidden="true" className={"dot " + tone} />
                    {label}
                  </span>
                </Row>
              );
            })}
          </div>
          <button
            className="engine-status-manage"
            onClick={() => {
              close();
              onManage();
            }}
          >
            Gerenciar motores
            <ChevronRight size={15} />
          </button>
        </>
      )}
    </LibraryPopover>
  );
}
