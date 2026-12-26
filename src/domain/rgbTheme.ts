export interface RgbConfig {
  colors: string[];
  duration: number;
  angle: number;
  reverse: boolean;
}
export interface RgbProfile {
  name: string;
  config: RgbConfig;
}
export const defaultRgbConfig: RgbConfig = {
  colors: ["#ff3355", "#ffb020", "#33d17a", "#00c8ff", "#7c5cff", "#ff40bc"],
  duration: 18,
  angle: 135,
  reverse: false,
};
export const rgbCycle = { min: 1, max: 60 } as const;
// Move a closed color strip by one full period. Only the direction switch changes its sign.
export function rgbShift(config: RgbConfig, time: number) {
  return ((time / (config.duration * 1000)) % 1) * (config.reverse ? -1 : 1);
}

export function rgbVector(angle: number, width: number, height: number) {
  const radians = (angle * Math.PI) / 180;
  const x = Math.sin(radians),
    y = -Math.cos(radians);
  const extent = Math.abs(x) * width + Math.abs(y) * height;
  return { x: x * extent, y: y * extent };
}

export function rgbFrame(config: RgbConfig, time: number) {
  const shift = rgbShift(config, time);
  const channels = config.colors.map((color) =>
    [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16)),
  );
  const sample = (offset: number) => {
    const scaled = ((offset - shift + 1) % 1) * channels.length;
    const index = Math.floor(scaled),
      fraction = scaled - index;
    const a = channels[index],
      b = channels[(index + 1) % channels.length];
    return a.map((value, i) => Math.round(value + (b[i] - value) * fraction));
  };
  const first = sample(0),
    second = sample(0.38);
  const color = (values: number[]) => `rgb(${values.join(",")})`;
  const strip = (colors: string[]) =>
    `repeating-linear-gradient(${config.angle}deg,${colors[0]} ${shift * 100}%,${colors.slice(1).join(",")},${colors[0]} ${(shift + 1) * 100}%)`;
  // Equal opacity across the entire moving band, including the loop seam.
  const background = strip(config.colors.map((hex) => hex + "52")) + ",#000000";
  return {
    first,
    stop1: color(first),
    stop2: color(second),
    gradient: strip(config.colors),
    wash: strip(config.colors.map((hex) => hex + "32")),
    background,
  };
}
export function normalizeRgbConfig(value: unknown): RgbConfig {
  const raw = (
    value && typeof value === "object" ? value : {}
  ) as Partial<RgbConfig>;
  const colors = Array.isArray(raw.colors)
    ? raw.colors
        .filter(
          (c): c is string =>
            typeof c === "string" && /^#[a-f0-9]{6}$/i.test(c),
        )
        .slice(0, 8)
    : [];
  const number = (n: unknown, fallback: number, min: number, max: number) =>
    typeof n === "number" && Number.isFinite(n)
      ? Math.min(max, Math.max(min, n))
      : fallback;
  return {
    colors: colors.length >= 2 ? colors : [...defaultRgbConfig.colors],
    duration: number(raw.duration, 18, rgbCycle.min, rgbCycle.max),
    angle: number(raw.angle, 135, 0, 360),
    reverse: raw.reverse === true,
  };
}
export function normalizeRgbProfiles(value: unknown): RgbProfile[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((p) => p && typeof p.name === "string" && p.name.trim())
    .slice(0, 12)
    .map((p) => ({
      name: p.name.trim().slice(0, 32),
      config: normalizeRgbConfig(p.config),
    }));
}

export const rgbSpeeds = [
  { label: "Lento", duration: 36 },
  { label: "Médio", duration: 18 },
  { label: "Rápido", duration: 6 },
] as const;
