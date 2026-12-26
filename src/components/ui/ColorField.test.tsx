import { cleanup, render, fireEvent, act } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { ColorField } from "./ColorField";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("merges input events and preserves the final color across a late render", () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
    frames.push(cb),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const onColor = vi.fn();
  const field = (value: string) => (
    <ColorField value={value} onColor={onColor} />
  );
  const view = render(field("#000000"));
  const input = view.container.querySelector("input")!;
  fireEvent.input(input, { target: { value: "#112233" } });
  fireEvent.input(input, { target: { value: "#223344" } });
  expect(frames).toHaveLength(1);
  act(() => frames.shift()!(0));
  expect(onColor).toHaveBeenCalledWith("#223344");
  fireEvent.input(input, { target: { value: "#abcdef" } });
  view.rerender(field("#223344"));
  expect(input.value).toBe("#abcdef");
  fireEvent.change(input);
  fireEvent.blur(input);
  expect(onColor).toHaveBeenCalledTimes(2);
  expect(onColor).toHaveBeenLastCalledWith("#abcdef");
});
