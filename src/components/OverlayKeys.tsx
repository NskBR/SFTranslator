import { Keyboard, RotateCcw } from "lucide-react";
import { UiSelect } from "./ui/UiSelect";
import "../styles/overlay-keys.css";

const options = ["F6", "F7", "F8", "F9", "F10", "F11"].map((value) => ({
  value,
  label: value,
}));
export function OverlayKeys({
  value = {},
  onChange,
}: {
  value?: Record<string, string>;
  onChange: (keys: Record<string, string>) => void;
}) {
  const key = value.menu ?? "F8";
  return (
    <section className="settings-panel overlay-keys">
      <header>
        <Keyboard size={19} />
        <h2>Menu sobre o jogo</h2>
        <button
          className="secondary"
          disabled={key === "F8"}
          onClick={() => onChange({})}
        >
          <RotateCcw size={14} /> Restaurar F8
        </button>
      </header>
      <p>
        Abra o menu do SFTranslator para consultar o histórico e fixar
        informações sobre o jogo. Use o modo janela ou sem bordas.
      </p>
      <div className="overlay-key-row">
        <div>
          <strong>Abrir ou fechar o menu</strong>
          <small>
            A mudança vale na próxima sessão. Escolha uma tecla livre no jogo.
          </small>
        </div>
        <UiSelect
          ariaLabel="Tecla do menu sobre o jogo"
          value={key}
          options={options}
          searchable={false}
          onChange={(menu) => onChange(menu === "F8" ? {} : { menu })}
        />
      </div>
    </section>
  );
}
