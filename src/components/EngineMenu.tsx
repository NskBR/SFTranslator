import { invoke } from "@tauri-apps/api/core";
import {
  History,
  RotateCcw,
  Ellipsis,
  HardDrive,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import { LibraryPopover } from "./LibraryTools";
import { showNotice } from "./ui/AppNotice";

type Report = {
  exclusive: number;
  shared: number;
  script: number;
  retained: string[];
  owners?: string[];
  issues: string[];
  scriptBroken: boolean;
  download: number;
  installed: boolean;
};
const actions = [
  ["verify", "Verificar integridade", ShieldCheck],
  ["repair", "Reparar motor", Wrench],
  ["space", "Ver espaço ocupado", HardDrive],
  ["remove", "Desinstalar motor", Trash2],
] as const;
type Action = (typeof actions)[number][0];

function size(n: number) {
  const i = n >= 1048576 ? 2 : n >= 1024 ? 1 : 0;
  return (
    (n / 1024 ** i).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) +
    " " +
    ["B", "KiB", "MiB"][i]
  );
}

export async function maintain(
  engine: string,
  action: Action,
  repair: () => Promise<boolean>,
) {
  const check = action === "verify" || action === "repair";
  const r = await invoke<Report>("engine_maintenance", {
    engine,
    action: check ? "verify" : "space",
  });
  const free = r.exclusive + r.script;
  const retained = r.retained.length
    ? " Permanecem em Dependências" + (r.owners?.length ? " (em uso por " + r.owners.join(", ") + ")" : "") + " — " +
      r.retained.join(", ") +
      " (" +
      size(r.shared) +
      ")."
    : "";
  const scope = import.meta.env.DEV
    ? " O modo dev compartilha os motores com a versão instalada."
    : "";
  const inform = (title: string, message: string, detail?: string) =>
    showNotice({
      kind: "warning",
      title: engine + " · " + title,
      message,
      detail,
    });
  if (action === "space") {
    await inform(
      "Espaço ocupado",
      "Exclusivo · " +
        size(free) +
        " (inclui " +
        size(r.script) +
        " de scripts locais). Compartilhado · " +
        size(r.shared) +
        ".",
      "Uma desinstalação pode liberar " + size(free) + "." + retained + scope,
    );
    return false;
  }
  if (action === "remove") {
    if (!r.installed && !r.script && !r.scriptBroken) {
      await inform(
        "Desinstalação",
        "Nenhum componente exclusivo instalado." + scope,
      );
      return false;
    }
    if (
      !(await showNotice({
        kind: "delete",
        title: "Desinstalar " + engine + "?",
        message: (free ? "Espaço estimado a liberar · " + size(free) + "." : "O cadastro do motor será removido. Não há arquivos exclusivos para liberar.") + retained,
        detail:
          "Remove os pacotes exclusivos e as versões locais dos scripts. Jogos, modelos e traduções serão preservados." +
          scope,
        action: "Desinstalar motor",
      }))
    )
      return false;
    await invoke("engine_maintenance", { engine, action, expected: free });
    return true;
  }
  const issues = [...r.issues, ...(r.scriptBroken ? ["Scripts locais"] : [])];
  if (!r.installed && !r.scriptBroken) {
    await inform(
      "Componentes",
      "Ative ou instale o motor antes de verificar os componentes nativos.",
    );
    return false;
  }
  if (!issues.length || action === "verify") {
    await inform(
      "Integridade",
      issues.length
        ? "Ausentes ou inválidos · " + issues.join(", ")
        : "Nenhum problema encontrado nos arquivos verificados.",
      (issues.length
        ? "Use Reparar motor para corrigir os componentes indicados."
        : "Os arquivos disponíveis foram conferidos localmente.") + scope,
    );
    return false;
  }
  if (
    !(await showNotice({
      kind: "install",
      title: "Reparar " + engine + "?",
      message: "Componentes a recuperar · " + issues.join(", "),
      detail:
        "Download de pacotes nativos · " +
        size(r.download) +
        "." +
        (r.scriptBroken
          ? " Os scripts locais serão restaurados pelo catálogo assinado."
          : "") +
        " Os jogos e as traduções serão preservados.",
      action: "Reparar motor",
    }))
  )
    return false;
  return repair();
}

export function EngineMenu({
  engine,
  busy,
  running,
  run,
  history,
  reinstall,
}: {
  reinstall?: () => void;
  history?: () => void;
  engine: string;
  busy: boolean;
  running: boolean;
  run: (action: Action) => void;
}) {
  return (
    <LibraryPopover
      label={"Mais opções de " + engine}
      trigger={<Ellipsis size={18} />}
    >
      {(close) => (
        <>
          {history && (
            <button
              onClick={() => {
                close();
                history();
              }}
            >
              <History size={16} />
              Histórico de versões
            </button>
          )}
          {reinstall && (
            <button disabled={busy || running} onClick={() => { close(); reinstall(); }}>
              <RotateCcw size={16} />
              Reinstalar
            </button>
          )}
          {actions.map(([action, label, Icon]) => (
            <button
              key={action}
              disabled={
                busy ||
                (running && (action === "repair" || action === "remove"))
              }
              className={action === "remove" ? "engine-uninstall" : undefined}
              onClick={() => {
                close();
                run(action);
              }}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </>
      )}
    </LibraryPopover>
  );
}
