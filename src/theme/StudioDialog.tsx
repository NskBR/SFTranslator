import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Mouse,
  Palette,
  Settings2,
  Shapes,
  Type,
  Monitor,
  X,
} from "lucide-react";
import { useDialogDismissGuard } from "../components/ui/useDialogDismissGuard";

const layout = [Shapes, "Navegação, formato da janela e contorno."] as const;
const panels = {
  layout,
  shape: layout,
  border: layout,
  controls: [Settings2, "Personalize a marca e os controles do aplicativo."],
  motion: [
    Mouse,
    "Animações, força da inércia e aparência da barra de rolagem.",
  ],
  font: [Type, "Escolha a fonte e o tamanho da interface."],
  background: [Palette, "Combine cores e ajuste o gradiente do fundo."],
  classic: [Monitor, "Alterne entre a interface moderna e a clássica."],
  rgb: [Palette, "Ajuste as cores e o movimento do fundo."],
  accentRgb: [Palette, "Ajuste as cores dos destaques sem alterar o fundo."],
} as const;
export type Panel = keyof typeof panels;

export function StudioDialog({
  panel,
  title,
  dirty,
  onCancel,
  onApply,
  children,
  tabs,
}: {
  panel: Panel;
  title: string;
  dirty: boolean;
  onCancel: () => void;
  onApply: () => void;
  children: ReactNode;
  tabs?: ReactNode;
}) {
  const [Icon, description] = panels[panel];
  const rgb = panel === "rgb" || panel === "accentRgb";
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.showModal();
    return () => previous?.focus();
  }, []);
  const warning = useDialogDismissGuard(ref, dirty, onCancel);
  return createPortal(
    <dialog
      ref={ref}
      className={`visual-editor studio-dialog${rgb ? " rgb-dialog" : ""}`}
      data-panel={panel}
      aria-labelledby="visual-editor-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <header>
        <span className="editor-heading-icon" aria-hidden="true">
          {rgb ? <span className="sf-editor-mark" /> : <Icon size={21} />}
        </span>
        <div>
          <h2 id="visual-editor-title">{title}</h2>
          <p>{description}</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={onCancel}>
          <X size={18} />
        </button>
      </header>
      {tabs}
      <div className="visual-editor-body">
        {children}
        {warning}
      </div>
      <footer>
        <small>Prévia ao vivo. Salve ao aplicar.</small>
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="primary" onClick={onApply}>
          {rgb ? "Aplicar e salvar" : "Aplicar"}
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}
