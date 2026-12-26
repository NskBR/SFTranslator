import type { ComponentPropsWithoutRef, CSSProperties } from "react";

type Props = Omit<ComponentPropsWithoutRef<"input">, "type" | "value"> & {
  value: number;
};

export function RangeField({ value, min = 0, max = 100, ...props }: Props) {
  const span = Number(max) - Number(min);
  const fraction = span > 0 ? (value - Number(min)) / span : 0;
  const percent = Math.max(0, Math.min(1, fraction)) * 100;
  return (
    <input
      {...props}
      type="range"
      min={min}
      max={max}
      value={value}
      style={{ ...props.style, "--range-fill": percent + "%" } as CSSProperties}
    />
  );
}
