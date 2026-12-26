import { useLayoutEffect, useRef, type InputHTMLAttributes } from "react";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "defaultValue" | "type" | "onChange" | "onInput"
> & { value: string; onColor: (color: string) => void };

// Let the native picker own its cursor. Coalesce drag events, but always
// flush the final selection before focus moves to another control.
export function ColorField({ value, onColor, ...props }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const update = useRef(onColor);
  const pending = useRef<string>();
  const last = useRef(value.toLowerCase());
  useLayoutEffect(() => {
    update.current = onColor;
  });
  useLayoutEffect(() => {
    const input = ref.current!;
    // A React commit can arrive after a newer native input event.
    if (pending.current !== undefined) return;
    last.current = value.toLowerCase();
    if (input.value !== last.current) input.value = last.current;
  }, [value]);
  useLayoutEffect(() => {
    const input = ref.current!;
    let frame: number | undefined;
    const flush = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      const color = pending.current ?? input.value;
      pending.current = undefined;
      if (last.current === color) return;
      last.current = color;
      update.current(color);
    };
    const move = () => {
      pending.current = input.value;
      if (frame === undefined) frame = requestAnimationFrame(flush);
    };
    input.addEventListener("input", move);
    input.addEventListener("change", flush);
    input.addEventListener("blur", flush);
    return () => {
      input.removeEventListener("input", move);
      input.removeEventListener("change", flush);
      input.removeEventListener("blur", flush);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);
  return <input {...props} ref={ref} type="color" defaultValue={value} />;
}
