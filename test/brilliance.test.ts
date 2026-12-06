// Perceptual brilliance as an exposure-like gain (#359). darktable scales
// UCS lightness L*, which tops out at 2.0989 as Y grows: a fixed brilliance
// then gave bright pixels far more gain than dark ones, and past a threshold
// a jump to Y ≈ 4.7e7, so a photo's bright centre bloomed into a white disc.
// The stage applies brilliance's lightness ratio to the compressed luminance
// Ŷ = Y^0.632 instead, which has no ceiling: a grey's Y is scaled by
// (1 + brilliance)^1.583 at every luminance.

import { describe, expect, it } from "vitest";
import { REC709_TO_REC2020, UCS_L_STAR_INVERSE_EXPONENT, apply3, workingHueChroma, yToLStar } from "../src/colour";
import { DEFAULT_PARAMS, FORMULAS, SLICE_COUNT, SLICE_NAMES, process709, processWorking, sliceWeights, type Params, type Slice, type Vec3 } from "../src/model";
import { dtCases, dtPixels, paramsOf } from "./support/dt-vectors";

const BLUE = SLICE_NAMES.indexOf("blue");
const ZERO: Slice = { hue: 0, chroma: 0, saturation: 0, brilliance: 0 };

const luminance = (rgb: Vec3): number => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];

/** A clear-sky blue (linear Rec.709) at luminance y. */
const SKY: Vec3 = [0.18, 0.32, 0.85];
const sky = (y: number): Vec3 => SKY.map((v) => (v * y) / luminance(SKY)) as unknown as Vec3;
const grey = (y: number): Vec3 => [y, y, y];

const RAMP = [0.05, 0.18, 0.5, 1, 2, 4];

const withBrilliance = (global: number, slice: number): Params => ({
  ...DEFAULT_PARAMS,
  brilliance: { ...DEFAULT_PARAMS.brilliance, global },
  slices: Array.from({ length: SLICE_COUNT }, (_, i) => (i === BLUE ? { ...ZERO, brilliance: slice } : ZERO)),
});

const gain = (px: Vec3, p: Params): number => luminance(process709(px, p)) / luminance(px);

/** Brilliance zeroed everywhere: global, tones and slices. */
const withoutBrilliance = (p: Params): Params => ({
  ...p,
  brilliance: { global: 0, shadows: 0, midtones: 0, highlights: 0 },
  slices: p.slices.map((s) => ({ ...s, brilliance: 0 })),
});

describe("perceptual brilliance", () => {
  it("puts a clear-sky blue in the blue slice", () => {
    const { hue, chroma } = workingHueChroma(apply3(REC709_TO_REC2020, SKY));
    expect(sliceWeights(hue, chroma)[BLUE]).toBeGreaterThan(0.9);
  });

  it.each([
    ["blue slice +1", withBrilliance(0, 1)],
    ["global +1 and blue slice +1", withBrilliance(1, 1)],
  ])("gains a sky blue alike at every luminance: %s", (_, p) => {
    const gains = RAMP.map((y) => gain(sky(y), p));
    for (const [i, y] of RAMP.entries()) {
      const out = process709(sky(y), p);
      for (const v of out) {
        expect(Number.isFinite(v), `Y ${y}`).toBe(true);
        expect(v, `Y ${y}`).toBeLessThan(16 * Math.max(...sky(y)));
      }
      expect(gains[i], `Y ${y}`).toBeGreaterThan(1.5);
    }
    expect(gains[RAMP.indexOf(1)] / gains[RAMP.indexOf(0.5)]).toBeLessThan(1.05);
    expect(Math.max(...gains) / Math.min(...gains)).toBeLessThan(1.15);
  });

  it("scales a grey's Y by (1 + brilliance)^1.583 at every luminance", () => {
    for (const b of [-0.5, 0.25, 1, 2]) {
      const p = withBrilliance(b, 0);
      const want = Math.pow(1 + b, UCS_L_STAR_INVERSE_EXPONENT);
      for (const y of [1e-4, ...RAMP, 64]) expect(Math.abs(gain(grey(y), p) / want - 1), `b ${b}, Y ${y}`).toBeLessThan(1e-6);
    }
  });

  it("darkens without inverting: lower, and in order", () => {
    const cases: [Params, ((y: number) => Vec3)[]][] = [
      [withBrilliance(-0.5, 0), [grey, sky]],
      [withBrilliance(0, -0.8), [sky]],
      [withBrilliance(-0.4, -0.4), [grey, sky]],
    ];
    for (const [p, pixels] of cases) {
      for (const make of pixels) {
        let last = 0;
        for (const y of [1e-4, 0.01, ...RAMP, 16, 64]) {
          const out = luminance(process709(make(y), p));
          expect(out).toBeLessThan(luminance(make(y)));
          expect(out).toBeGreaterThan(last);
          last = out;
        }
      }
    }
  });

  it("still takes the image to black at -1", () => {
    for (const y of [0.18, 4]) for (const v of process709(grey(y), withBrilliance(-1, 0))) expect(v).toBe(0);
  });

  it("is darktable's, bit for bit, while every brilliance is zero", () => {
    const slices: Params["slices"] = Array.from({ length: SLICE_COUNT }, (_, i) => ({ hue: 20 * i - 60, chroma: 0.1 * i - 0.3, saturation: 0.6 - 0.2 * i, brilliance: 0 }));
    for (const c of dtCases.filter((k) => k.params.saturation_formula === FORMULAS.perceptual)) {
      for (const p of [withoutBrilliance(paramsOf(c)), { ...withoutBrilliance(paramsOf(c)), slices }]) {
        for (const px of dtPixels) {
          const got = processWorking(px, p);
          const want = processWorking(px, p, { darktableBrilliance: true });
          for (let i = 0; i < 3; i++) expect(Object.is(got[i], want[i]), c.name).toBe(true);
        }
      }
    }
  });

  // darktable's brilliance moves a grey's L* by a ratio; the stage moves
  // Ŷ by the same ratio. Global and every tone go through it. The ratio is
  // read back from darktable's Y through L*'s steep top, hence 1e-5.
  it.each([
    ["global", { global: 1, shadows: 0, midtones: 0, highlights: 0 }],
    ["shadows", { global: 0, shadows: 1, midtones: 0, highlights: 0 }],
    ["midtones", { global: 0, shadows: 0, midtones: 1, highlights: 0 }],
    ["highlights", { global: 0, shadows: 0, midtones: 0, highlights: 1 }],
    ["all together", { global: 0.3, shadows: -0.2, midtones: 0.5, highlights: 0.4 }],
  ])("applies darktable's lightness ratio to Ŷ: %s", (_, brilliance) => {
    const p: Params = { ...DEFAULT_PARAMS, brilliance };
    for (const y of [0.02, 0.18, 0.5]) {
      const ratio = yToLStar(processWorking(grey(y), p, { darktableBrilliance: true })[1]) / yToLStar(y);
      const got = processWorking(grey(y), p)[1] / y;
      expect(Math.abs(got / Math.pow(ratio, UCS_L_STAR_INVERSE_EXPONENT) - 1), `Y ${y}`).toBeLessThan(1e-5);
    }
  });

  it("leaves JzAzBz as darktable has it", () => {
    const p: Params = { ...withBrilliance(0.6, 0.6), formula: FORMULAS.jzazbz };
    for (const px of dtPixels) {
      const got = processWorking(px, p);
      const want = processWorking(px, p, { darktableBrilliance: true });
      for (let i = 0; i < 3; i++) expect(Object.is(got[i], want[i])).toBe(true);
    }
  });
});
