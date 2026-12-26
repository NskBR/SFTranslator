import { describe, it, expect } from "vitest";
import {
  rgbFrame,
  rgbShift,
  rgbVector,
  normalizeRgbConfig,
  normalizeRgbProfiles,
  defaultRgbConfig,
} from "./rgbTheme";

describe("RGB preferences", () => {
  it("bounds imported values and rejects invalid colors", () => {
    expect(
      normalizeRgbConfig({
        duration: -1,
        angle: 999,
        colors: ["red", "#fff", "url(x)"],
        reverse: "yes",
      }),
    ).toEqual({ ...defaultRgbConfig, duration: 1, angle: 360 });
    expect(
      normalizeRgbConfig({
        duration: Infinity,
        colors: ["#ffffff", "#000000"],
      }),
    ).toEqual({ ...defaultRgbConfig, colors: ["#ffffff", "#000000"] });
  });
  it("limits each set of profiles", () => {
    const config = defaultRgbConfig;
    expect(
      normalizeRgbProfiles(
        Array.from({ length: 20 }, () => ({ name: "profile", config })),
      ),
    ).toHaveLength(12);
  });
});
it.each([false, true])(
  "moves a two-color strip through the seam without turning back, reverse=%s",
  (reverse) => {
    const config = {
      colors: ["#ff0000", "#0000ff"],
      angle: 90,
      duration: 4,
      reverse,
    };
    const step = (reverse ? -1 : 1) / 8;
    for (let index = 0; index < 16; index++) {
      const now = rgbShift(config, index * 500);
      const next = rgbShift(config, (index + 1) * 500);
      const distance = next - now;
      expect(distance - Math.round(distance)).toBeCloseTo(step);
    }
    expect(rgbFrame(config, 4000)).toEqual(rgbFrame(config, 0));
    expect(rgbFrame(config, 1000).gradient).toContain(
      "repeating-linear-gradient",
    );
    expect(rgbFrame(config, 1000).gradient).not.toBe(
      rgbFrame(config, 3000).gradient,
    );
  },
);
it("matches CSS angles on a rectangular surface", () => {
  expect(rgbVector(90, 800, 400).x).toBeCloseTo(800);
  expect(rgbVector(0, 800, 400).y).toBeCloseTo(-400);
});
it("moves the button rim and tint together instead of pulsing a solid fill", () => {
  const config = {
    ...defaultRgbConfig,
    colors: ["#ff0000", "#000000"],
    duration: 4,
  };
  const frame = rgbFrame(config, 1000);
  expect(frame.background).toContain(
    "#ff000052 25%,#00000052,#ff000052 125%),#000000",
  );
  expect(frame.gradient).toContain("#ff0000 25%,#000000,#ff0000 125%");
  expect(frame.wash).toContain("#ff000032 25%,#00000032,#ff000032 125%");
});
