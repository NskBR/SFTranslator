import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, Plus, Search, ChevronDown } from "lucide-react";

type Props<T extends string> = {
  value: T;
  options: { value: T; label: string; group?: string; image?: string }[];
  onChange: (value: T) => void;
  ariaLabel: string;
  variant?: "field" | "library" | "session";
  searchable?: boolean;
  groupNames?: string[];
};

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function UiSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  variant = "field",
  groupNames = [],
  searchable = variant === "field",
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const session = variant === "session";
  const library = variant === "library";
  const selected = options.find((o) => o.value === value);
  const term = normalize(query.trim());
  const groups = session
    ? [
        ...new Set([
          ...groupNames,
          ...options.map((o) => o.group).filter((g): g is string => !!g),
        ]),
      ]
    : [];
  const filters = ["", ...groups];
  const currentGroup = groups.includes(group) ? group : "";
  const matches = options.filter(
    (o) =>
      (!currentGroup || o.group === currentGroup) &&
      (!term ||
        normalize([o.label, o.group, o.value].join(" ")).includes(term)),
  );
  function switchGroup(next: string) {
    setGroup(next);
    setActive(0);
  }
  const index = Math.min(active, matches.length - 1);

  function expand() {
    setQuery("");
    setGroup("");
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  function choose(item: Props<T>["options"][number]) {
    close();
    onChange(item.value);
  }

  useLayoutEffect(() => {
    const node = menu.current,
      anchor = trigger.current;
    if (!open || !node || !anchor) return;
    node.setAttribute("popover", "manual");
    if (node.showPopover && !node.matches(":popover-open")) node.showPopover();
    function position() {
      if (!anchor || !node) return;
      const r = anchor.getBoundingClientRect();
      node.style.maxHeight = "308px";
      node.style.minWidth =
        Math.min(innerWidth - 20, Math.max(r.width, session ? 245 : 172)) +
        "px";
      const below = innerHeight - r.bottom - 16,
        above = r.top - 16;
      const up = below < Math.min(308, node.scrollHeight + 2) && above > below;
      node.style.maxHeight =
        Math.min(308, Math.max(0, up ? above : below)) + "px";
      node.style.left =
        Math.max(10, Math.min(r.left, innerWidth - node.offsetWidth - 10)) +
        "px";
      node.style.top =
        (up ? r.top - node.offsetHeight - 6 : r.bottom + 6) + "px";
    }
    position();
    if (!node.contains(document.activeElement))
      (
        node.querySelector<HTMLElement>("input, [role=listbox]") ??
        (node as HTMLElement)
      ).focus({ preventScroll: true });
    const outside = (e: Event) => {
      if (
        !node.contains(e.target as Node) &&
        !anchor.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", position);
    };
  }, [open, session, query, options.length, currentGroup, searchable]);
  useLayoutEffect(() => {
    if (open)
      menu.current
        ?.querySelector(".is-active")
        ?.scrollIntoView?.({ block: "nearest" });
  }, [open, index, query, currentGroup]);

  function keys(e: KeyboardEvent) {
    if (
      session &&
      groups.length &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
      (!(e.target instanceof HTMLInputElement) || e.altKey)
    ) {
      e.preventDefault();
      const next =
        (filters.indexOf(currentGroup) +
          (e.key === "ArrowLeft" ? -1 : 1) +
          filters.length) %
        filters.length;
      switchGroup(filters[next]);
      return;
    }
    if (e.key === "Tab") {
      close();
      return;
    }
    if (e.key === "Escape") close();
    else if (e.key === "Enter") {
      if (matches[index]) choose(matches[index]);
    } else if (e.key === "ArrowDown")
      setActive(index + 1 >= matches.length ? 0 : index + 1);
    else if (e.key === "ArrowUp")
      setActive(index <= 0 ? Math.max(0, matches.length - 1) : index - 1);
    else if (!searchable && e.key === "Home") setActive(0);
    else if (!searchable && e.key === "End")
      setActive(Math.max(0, matches.length - 1));
    else return;
    e.stopPropagation();
    e.preventDefault();
  }
  const innerList = searchable || session;
  const activeId = index >= 0 ? id + "-" + index : undefined;
  const button = (
    <button
      type="button"
      ref={trigger}
      className={
        session
          ? "start-session"
          : library
            ? "library-dropdown-trigger" + (open ? " open" : "")
            : "ui-select-trigger"
      }
      aria-label={ariaLabel}
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-controls={open ? id : undefined}
      disabled={session && !options.length && !groups.length}
      data-tip={
        session
          ? options.length
            ? "Escolha um jogo para iniciar"
            : "Nenhum outro jogo disponível"
          : undefined
      }
      onClick={() => (open ? close() : expand())}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          expand();
        }
      }}
    >
      {session ? (
        <>
          <Plus size={15} />
          Nova sessão
        </>
      ) : (
        <>
          <span>{selected?.label ?? "Selecione"}</span>
          <ChevronDown size={15} />
        </>
      )}
    </button>
  );
  return (
    <>
      {session ? (
        button
      ) : (
        <div
          className={
            library ? "library-dropdown" : "ui-select" + (open ? " open" : "")
          }
        >
          {button}
        </div>
      )}
      {open &&
        createPortal(
          <div
            ref={menu}
            className="choice-popup"
            tabIndex={-1}
            onKeyDown={keys}
            onClick={(e) => e.stopPropagation()}
            role={innerList ? undefined : "listbox"}
            aria-label={ariaLabel}
            id={innerList ? undefined : id}
            aria-activedescendant={innerList ? undefined : activeId}
          >
            {groups.length > 0 && (
              <div
                className="engine-filters"
                role="group"
                aria-label="Filtrar por motor"
              >
                {filters.map((g) => (
                  <button
                    key={g}
                    type="button"
                    tabIndex={-1}
                    aria-pressed={g === currentGroup}
                    aria-controls={id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => switchGroup(g)}
                  >
                    {g || "Todos"}
                    <span aria-hidden="true">
                      {g
                        ? options.filter((o) => o.group === g).length
                        : options.length}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {searchable && (
              <div className="choice-search">
                <Search size={15} />
                <input
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={id}
                  aria-activedescendant={activeId}
                  placeholder={session ? "Buscar jogo" : "Digite para buscar"}
                  aria-label={"Buscar em " + ariaLabel}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                />
              </div>
            )}
            <div
              className="choice-items"
              role={innerList ? "listbox" : undefined}
              tabIndex={session && !searchable ? -1 : undefined}
              aria-activedescendant={
                session && !searchable ? activeId : undefined
              }
              aria-label={innerList ? ariaLabel : undefined}
              id={innerList ? id : undefined}
            >
              {matches.map((o, i) => (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  id={id + "-" + i}
                  aria-selected={value === o.value}
                  className={index === i ? "is-active" : ""}
                  onClick={() => choose(o)}
                >
                  {o.image && <img alt="" src={o.image} />}
                  <span>{o.label}</span>
                  {o.group && !currentGroup && <small>{o.group}</small>}
                  {value === o.value && <Check size={15} />}
                </button>
              ))}
              {!matches.length && (
                <p>
                  {session && !term
                    ? "Nenhum jogo disponível"
                    : "Nenhum resultado"}
                </p>
              )}
            </div>
          </div>,
          trigger.current?.closest("dialog") ?? document.body,
        )}
    </>
  );
}
