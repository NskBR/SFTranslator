import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { AlertTriangle, Download, Link2, Trash2, X } from "lucide-react";

type Notice = {
  title: string;
  message: string;
  detail?: string;
  iconData?: string;
  kind: "install" | "link" | "delete" | "warning";
  action?: string;
};
type Request = Notice & { resolve: (answer: boolean) => void };

const queue: Request[] = [];
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const current = () => queue[0];
const notify = () => listeners.forEach(listener => listener());

export function showNotice(notice: Notice) {
  return new Promise<boolean>(resolve => {
    queue.push({ ...notice, resolve });
    notify();
  });
}

export function AppNotice() {
  const request = useSyncExternalStore(subscribe, current);
  const dialog = useRef<HTMLDialogElement>(null);
  const safeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !request) return;
    node.showModal();
    safeButton.current?.focus();
    return () => node.close();
  }, [request]);

  if (!request) return null;
  const { title, message, detail, iconData, kind, action } = request;
  const Icon = { install: Download, link: Link2, delete: Trash2, warning: AlertTriangle }[kind];
  function answer(accepted: boolean) {
    if (!request || current() !== request) return;
    queue.shift();
    request.resolve(accepted);
    notify();
  }

  return (
    <dialog className="app-notice" data-kind={kind} ref={dialog}
      aria-labelledby="notice-title" aria-describedby="notice-content"
      onCancel={event => { event.preventDefault(); answer(false); }}>
      <header>
        <span className="notice-icon">
          {iconData ? <img src={iconData} alt="" /> : <Icon size={21} />}
        </span>
        <h2 id="notice-title">{title}</h2>
        <button aria-label="Fechar" onClick={() => answer(false)}><X size={17} /></button>
      </header>
      <div id="notice-content">
        <p>{message}</p>
        {detail && <p className="notice-detail">{detail}</p>}
      </div>
      <footer>
        <button ref={safeButton} className={action ? "secondary" : "primary"}
          onClick={() => answer(false)}>{action ? "Cancelar" : "Entendi"}</button>
        {action && <button className={kind === "delete" ? "danger-button" : "primary"}
          onClick={() => answer(true)}><Icon size={15} />{action}</button>}
      </footer>
    </dialog>
  );
}
