import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VirtualDownloadList } from "./VirtualItems";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("preserves measured row spacing when only the viewport width changes", () => {
  const observers = new Map<Element, (el: Element) => void>();
  vi.stubGlobal("ResizeObserver", class {
    constructor(private notify: (entries: {target: Element}[]) => void) {}
    observe(el: Element) {
      observers.set(el, target => this.notify([{target}]));
    }
    disconnect() {}
  });
  const { container } = render(
    <VirtualDownloadList items={[{id:"a"}, {id:"b"}]} view="list" renderItem={item => item.id} />
  );
  const viewport = container.querySelector(".virtual-download-list")!;
  const [first, second] = Array.from(container.querySelectorAll<HTMLElement>("[data-row-key]"));
  vi.spyOn(first, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 900, 61));
  act(() => observers.get(first)!(first));
  expect(second.style.top).toBe("67px");
  Object.defineProperty(viewport, "clientWidth", {value: 1000});
  act(() => observers.get(viewport)!(viewport));
  expect(second.style.top).toBe("67px");
});
