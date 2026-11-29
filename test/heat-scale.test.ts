import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { HOT } from "../src/lib/heat.js";
import { GRAPH_JS } from "../src/lib/notes-graph.js";

interface Scale {
  HOT: number;
  WARM: number;
  rgb(h: number, light?: boolean): number[];
  band(h: number | null): string;
  BANDS: [string, string, number | null][];
}

// The page's heat scale lives in the client script; run it the way the browser would.
const ctx: { selfloreHeat?: Scale } = {};
vm.runInNewContext(GRAPH_JS, ctx);
const scale = ctx.selfloreHeat!;

const STAGE = [11, 11, 13]; // --stage in the dark theme, and the 3D stage in both
const PAPER = [251, 250, 248]; // --stage in the light theme

function luminance([r, g, b]: number[]): number {
  const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const contrast = (a: number[], b: number[]) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
const steps = Array.from({ length: 21 }, (_, i) => i / 20);

describe("heat scale", () => {
  it("gets brighter as it gets hotter on the dark stage, and never dimmer", () => {
    const lum = steps.map((h) => luminance(scale.rgb(h)));
    for (let i = 1; i < lum.length; i++) expect(lum[i]).toBeGreaterThanOrEqual(lum[i - 1]);
    expect(lum[20]).toBeGreaterThan(lum[0] * 2); // the ends are far apart, not a flat ramp
  });

  it("gets darker as it gets hotter on a light surface", () => {
    const lum = steps.map((h) => luminance(scale.rgb(h, true)));
    for (let i = 1; i < lum.length; i++) expect(lum[i]).toBeLessThanOrEqual(lum[i - 1]);
  });

  it("every step can be seen against its stage", () => {
    for (const h of steps) {
      expect(contrast(scale.rgb(h), STAGE)).toBeGreaterThanOrEqual(3);
      expect(contrast(scale.rgb(h, true), PAPER)).toBeGreaterThanOrEqual(3);
    }
  });

  it("is warm only: no step is blue-dominant past the settled end", () => {
    for (const h of steps.filter((s) => s >= 0.3)) {
      const [r, , b] = scale.rgb(h);
      expect(r).toBeGreaterThan(b);
    }
  });

  it("names its bands the way heat.ts draws the line for stuck", () => {
    expect(scale.HOT).toBe(HOT);
    expect(scale.band(null)).toBe("none");
    expect(scale.band(HOT)).toBe("stuck");
    expect(scale.band(0.6)).toBe("warm");
    expect(scale.band(0.4)).toBe("mixed");
    expect(scale.band(0.1)).toBe("settled");
    // Every band the page lists is one band() can return, and a mid note is never called settled.
    expect(scale.BANDS.map((b) => b[0])).toEqual(["stuck", "warm", "mixed", "settled", "none"]);
    for (const [name, , sample] of scale.BANDS) expect(scale.band(sample)).toBe(name);
  });
});
