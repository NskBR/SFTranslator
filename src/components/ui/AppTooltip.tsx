import { useEffect } from "react";

export function AppTooltip() {
  useEffect(() => {
    const tip = document.createElement("div");
    tip.className = "app-tooltip";
    tip.id = "app-tooltip";
    tip.setAttribute("role", "tooltip");
    tip.setAttribute("popover", "manual");
    let owner: HTMLElement | null = null;
    let timer: number | undefined;
    const observer = new MutationObserver(() => {
      if (owner && !owner.isConnected) hide();
    });

    function hide() {
      window.clearTimeout(timer);
      observer.disconnect();
      if (owner?.getAttribute("aria-describedby") === tip.id)
        owner.removeAttribute("aria-describedby");
      owner = null;
      tip.remove();
    }

    function target(node: EventTarget | null) {
      return node instanceof Element
        ? node.closest<HTMLElement>("[data-tip],button[aria-label]")
        : null;
    }
    function enter(event: Event) {
      const el = target(event.target);
      if (el === owner) return;
      hide();
      if (!el || el.getAttribute("aria-expanded") === "true") return;
      const text =
        el.dataset.tip ||
        (!el.textContent?.trim() && el.getAttribute("aria-label"));
      if (!text) return;
      owner = el;
      timer = window.setTimeout(
        () => {
          if (!el.isConnected || el.getAttribute("aria-expanded") === "true")
            return hide();
          tip.textContent = text;
          (el.closest("dialog") ?? document.body).append(tip);
          tip.showPopover?.();
          const r = el.getBoundingClientRect();
          const x = r.left + (r.width - tip.offsetWidth) / 2;
          const y = r.top - tip.offsetHeight - 8;
          tip.style.left =
            Math.max(8, Math.min(x, innerWidth - tip.offsetWidth - 8)) + "px";
          tip.style.top =
            Math.max(
              8,
              y >= 8
                ? y
                : Math.min(r.bottom + 8, innerHeight - tip.offsetHeight - 8),
            ) + "px";
          if (
            !el.hasAttribute("aria-describedby") &&
            text !== el.getAttribute("aria-label")
          )
            el.setAttribute("aria-describedby", tip.id);
          observer.observe(document.body, { childList: true, subtree: true });
        },
        event.type === "focusin" ? 150 : 400,
      );
    }
    function leave(event: Event) {
      if (target((event as MouseEvent).relatedTarget) !== owner) hide();
    }
    const events = {
      pointerover: enter,
      pointerout: leave,
      focusin: enter,
      focusout: leave,
      pointerdown: hide,
      keydown: hide,
      scroll: hide,
      resize: hide,
      blur: hide,
    };
    for (const [name, handler] of Object.entries(events))
      window.addEventListener(name, handler, true);
    return () => {
      hide();
      for (const [name, handler] of Object.entries(events))
        window.removeEventListener(name, handler, true);
    };
  }, []);
  return null;
}
