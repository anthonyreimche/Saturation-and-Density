// The panel over the photo's bag: presets, the four tabs and their sliders,
// the slice picker, the masks tab, reset, and the mask registration.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { activate } from "../src/index";
import { DEFAULT_PARAMS, FORMULAS, SLICE_NAMES, SLICE_SWATCHES, type Params } from "../src/model";
import { SaturationDensityPanel } from "../src/Panel";
import { PARAM_KEYS, bagPatch, qualified, readParams, resetPatch } from "../src/params";
import { PRESETS } from "../src/presets";
import { React } from "../src/rt";
import { fakeApi } from "./support/fake-api";

function setup(initial: Params = DEFAULT_PARAMS) {
  const rig = fakeApi(bagPatch(initial));
  activate(rig.api);
  const view = render(<SaturationDensityPanel />);
  const sliders = () => rig.sliders(view.container);
  const labels = () => sliders().map((s) => s.label);
  const slider = (label: string) => {
    const found = sliders().find((s) => s.label === label);
    if (!found) throw new Error(`no slider ${label}`);
    return found;
  };
  const tab = (name: string) => act(() => void fireEvent.click(screen.getByRole("tab", { name })));
  const params = () => readParams(rig.params());
  return { rig, view, sliders, labels, slider, tab, params };
}

afterEach(cleanup);

describe("presets", () => {
  it("lists every preset and writes its params as one undo step", () => {
    const { rig, params } = setup();
    const menu = screen.getByLabelText("Saturation & Density preset") as HTMLSelectElement;
    expect([...menu.options].map((o) => o.textContent)).toEqual(["Presets", ...PRESETS.map((p) => p.label)]);
    const legacy = PRESETS[0];
    act(() => void fireEvent.change(menu, { target: { value: legacy.id } }));
    expect(params()).toEqual(legacy.params);
    expect(rig.params()).toMatchObject(bagPatch(legacy.params));
    expect(rig.commits).toEqual(["Saturation & Density: preset"]);
    expect(rig.details).toEqual([legacy.label]);
  });
});

describe("tabs", () => {
  it("offers Global, Tones, Slices and Masks", () => {
    setup();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Global", "Tones", "Slices", "Masks"]);
  });

  it("Global shows chroma, vibrance, saturation and brilliance", () => {
    const { labels } = setup();
    expect(labels()).toEqual(["Chroma", "Vibrance", "Saturation", "Brilliance"]);
  });

  it("Tones shows shadows, midtones and highlights for each effect", () => {
    const { labels, tab } = setup();
    tab("Tones");
    expect(labels()).toEqual(["Shadows", "Midtones", "Highlights", "Shadows", "Midtones", "Highlights", "Shadows", "Midtones", "Highlights"]);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Chroma", "Saturation", "Brilliance"]);
  });

  it("Slices shows hue, chroma, saturation and brilliance for the chosen slice", () => {
    const { labels, tab } = setup();
    tab("Slices");
    expect(labels()).toEqual(["Hue", "Chroma", "Saturation", "Brilliance"]);
    for (const name of SLICE_NAMES) expect(screen.getByRole("button", { name: new RegExp(`^${name}`, "i") })).toBeTruthy();
  });

  it("Masks shows the formula, then the fall-offs and fulcrums under their own headings", () => {
    const { labels, tab } = setup();
    tab("Masks");
    expect(labels()).toEqual(["Shadows", "Highlights", "Grey", "White"]);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Fall-off", "Fulcrum"]);
    const formula = screen.getByLabelText("Saturation formula") as HTMLSelectElement;
    expect([...formula.options].map((o) => o.textContent)).toEqual(["Perceptual", "JzAzBz"]);
  });
});

describe("sliders", () => {
  it("write the qualified key as a fraction, merged with the rest, and commit on release", () => {
    const { rig, slider, params } = setup({ ...DEFAULT_PARAMS, vibrance: 0.4 });
    act(() => slider("Chroma").onChange(25));
    expect(rig.params()[qualified("sdChroma")]).toEqual([0.25, 0, 0, 0]);
    expect(params().vibrance).toBe(0.4);
    act(() => slider("Chroma").onCommit?.());
    expect(rig.commits).toEqual(["Saturation & Density: chroma"]);
  });

  it("commit what they set, as the slider shows it", () => {
    const { rig, slider, tab, sliders } = setup();
    act(() => slider("Chroma").onChange(25));
    act(() => slider("Chroma").onCommit?.());
    tab("Tones");
    act(() => sliders()[1].onChange(-40));
    act(() => sliders()[1].onCommit?.());
    tab("Slices");
    act(() => slider("Hue").onChange(12));
    act(() => slider("Hue").onCommit?.());
    tab("Masks");
    act(() => slider("White").onChange(-3.5));
    act(() => slider("White").onCommit?.());
    expect(rig.details).toEqual(["Chroma 25%", "Chroma midtones -40%", "Red hue 12°", "White fulcrum -3.5 EV"]);
  });

  it("show percentages and reset on double-click to neutral", () => {
    const { slider } = setup({ ...DEFAULT_PARAMS, vibrance: 0.2 });
    expect(slider("Vibrance")).toMatchObject({ value: 20, min: -100, max: 100, defaultValue: 0 });
  });

  it("Global writes vibrance and the global members of saturation and brilliance", () => {
    const { slider, params } = setup();
    act(() => slider("Vibrance").onChange(-30));
    act(() => slider("Saturation").onChange(10));
    act(() => slider("Brilliance").onChange(-5));
    expect(params().vibrance).toBeCloseTo(-0.3, 12);
    expect(params().saturation.global).toBeCloseTo(0.1, 12);
    expect(params().brilliance.global).toBeCloseTo(-0.05, 12);
  });

  it("Tones write the right effect and tone", () => {
    const { sliders, tab, params } = setup();
    tab("Tones");
    act(() => sliders()[0].onChange(50));
    act(() => sliders()[5].onChange(-20));
    act(() => sliders()[7].onChange(70));
    expect(params().chroma.shadows).toBeCloseTo(0.5, 12);
    expect(params().saturation.highlights).toBeCloseTo(-0.2, 12);
    expect(params().brilliance.midtones).toBeCloseTo(0.7, 12);
    expect(params().chroma.global).toBe(0);
  });

  it("show their value snapped to the step", () => {
    const { slider, view } = setup({ ...DEFAULT_PARAMS, chroma: { ...DEFAULT_PARAMS.chroma, global: 0.0938 } });
    expect(slider("Chroma").value).toBe(9);
    expect(within(view.container).getByText(/^Chroma /).textContent).toBe("Chroma 9");
  });

  it("sit in gap-2 stacks inside a gap-4 tab body", () => {
    const { view, tab } = setup();
    for (const name of ["Global", "Tones", "Slices", "Masks"]) {
      tab(name);
      const rows = [...view.container.querySelectorAll("[data-slider]")];
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const group = row.closest("[data-gap]");
        expect(group?.getAttribute("data-gap")).toBe("2");
        expect(group?.parentElement?.closest("[data-gap]")?.getAttribute("data-gap")).toBe("4");
      }
    }
  });

  it("carry a tooltip that tells them from the basic sliders", () => {
    const { slider } = setup();
    expect(slider("Chroma").title).toBe("Adds or removes colour at constant luminance (additive).");
    expect(slider("Saturation").title).toMatch(/^Subtractive saturation/);
    expect(slider("Brilliance").title).toMatch(/greys as well as colours/);
    expect(slider("Brilliance").title).toMatch(/-100/);
    expect(slider("Brilliance").title).not.toMatch(/relative to greys/);
    expect(slider("Vibrance").title).toMatch(/low-chroma colours more/);
  });

  it("and the README describe Brilliance as it renders: greys move with colours", () => {
    const readme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "README.md"), "utf8");
    const line = readme.split(/\r?\n/).find((l) => l.startsWith("- **Brilliance**")) ?? "";
    expect(line).toMatch(/greys as well as colours/);
    expect(line).not.toMatch(/relative to greys/);
  });

  // Core's label column is 80px; past ten characters a label wraps once Larger
  // text is on, and the row grows to twice the height of a core slider's.
  it("keep labels short enough for core's label column", () => {
    const { labels, tab } = setup();
    for (const name of ["Global", "Tones", "Slices", "Masks"]) {
      tab(name);
      for (const label of labels()) expect(label.length, label).toBeLessThanOrEqual(10);
    }
  });

  it("are core's sliders with no wrapper of their own", () => {
    const { view, tab } = setup();
    for (const name of ["Global", "Tones", "Slices", "Masks"]) {
      tab(name);
      for (const row of view.container.querySelectorAll("[data-slider]")) {
        expect(row.parentElement?.hasAttribute("data-gap")).toBe(true);
      }
    }
    expect(view.container.querySelector("[inert]")).toBeNull();
  });
});

describe("slices", () => {
  it("edit the selected slice's slot of the array", () => {
    const { rig, slider, tab, params } = setup();
    tab("Slices");
    act(() => void fireEvent.click(screen.getByRole("button", { name: /^blue/i })));
    act(() => slider("Hue").onChange(-40));
    act(() => slider("Saturation").onChange(30));
    expect(params().slices[4]).toEqual({ hue: -40, chroma: 0, saturation: 0.3, brilliance: 0 });
    expect(params().slices[0]).toEqual(DEFAULT_PARAMS.slices[0]);
    const arr = rig.params()[qualified("sdSlices")] as number[];
    expect(arr.slice(16, 20)).toEqual([-40, 0, 0.3, 0]);
  });

  it("shows the hue in degrees", () => {
    const { slider, tab } = setup();
    tab("Slices");
    expect(slider("Hue")).toMatchObject({ min: -180, max: 180, defaultValue: 0 });
  });

  it("mark each slice with the kit's ring in its colour, filled for the chosen one (#369)", () => {
    const { tab } = setup();
    tab("Slices");
    const blue = screen.getByRole("button", { name: /^blue/i });
    act(() => void fireEvent.click(blue));
    const mark = (b: HTMLElement) => b.querySelector("[data-mark]") as HTMLElement;
    expect(mark(blue).getAttribute("data-mark")).toBe(SLICE_SWATCHES[4]);
    expect(mark(blue).getAttribute("data-filled")).toBe("true");
    expect(mark(screen.getByRole("button", { name: /^red/i })).getAttribute("data-filled")).toBe("false");
  });

  it("mark the slices that are not neutral", () => {
    const slices = DEFAULT_PARAMS.slices.map((s, i) => (i === 2 ? { ...s, chroma: 0.2 } : s));
    const { tab } = setup({ ...DEFAULT_PARAMS, slices });
    tab("Slices");
    const edited = screen.getAllByRole("button").filter((b) => /\(edited\)$/.test(b.getAttribute("aria-label") ?? ""));
    expect(edited.map((b) => b.getAttribute("aria-label"))).toEqual(["Green (edited)"]);
  });
});

describe("masks", () => {
  it("disable the white fulcrum under JzAzBz only", () => {
    const { slider, tab } = setup();
    tab("Masks");
    expect(slider("White").disabled).toBe(false);
    act(() => void fireEvent.change(screen.getByLabelText("Saturation formula"), { target: { value: String(FORMULAS.jzazbz) } }));
    expect(slider("White").disabled).toBe(true);
    expect(slider("White").title).toMatch(/Not used by JzAzBz/);
    expect(slider("Shadows").disabled).toBe(false);
  });

  it("write the formula, fall-offs and fulcrums in their units", () => {
    const { rig, slider, tab, params } = setup();
    tab("Masks");
    act(() => void fireEvent.change(screen.getByLabelText("Saturation formula"), { target: { value: String(FORMULAS.jzazbz) } }));
    act(() => slider("Shadows").onChange(150));
    act(() => slider("Grey").onChange(25));
    act(() => slider("White").onChange(2.5));
    expect(params().formula).toBe(FORMULAS.jzazbz);
    expect(params().masks).toMatchObject({ shadowsWeight: 1.5, maskGreyFulcrum: 0.25, whiteFulcrum: 2.5 });
    expect(rig.commits).toEqual(["Saturation & Density: formula"]);
  });

  // Core prints a positive value as "+" and the raw number in a 48px box,
  // which holds five characters with Larger text on: "+18.45" is clipped.
  it("reset the grey fulcrum to its exact default and show it in five characters", () => {
    const { slider, tab, params } = setup({ ...DEFAULT_PARAMS, masks: { ...DEFAULT_PARAMS.masks, maskGreyFulcrum: 0.3 } });
    tab("Masks");
    const fulcrum = slider("Grey");
    expect(fulcrum.defaultValue).toBeCloseTo(18.45, 10);
    expect(`+${fulcrum.value}`.length).toBeLessThanOrEqual(5);
    expect(String(fulcrum.step).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(1);
    act(() => fulcrum.onChange(fulcrum.defaultValue ?? 0));
    expect(params().masks.maskGreyFulcrum).toBeCloseTo(0.1845, 12);
  });
});

describe("inset", () => {
  it("matches core's 12px dock panels, and leaves a mask's card to inset it", () => {
    const dock = setup();
    expect((dock.view.container.firstElementChild as HTMLElement).style.padding).toBe("12px");
    cleanup();
    const rig = fakeApi();
    activate(rig.api);
    rig.setMask("m1");
    const view = render(<SaturationDensityPanel />);
    expect((view.container.firstElementChild as HTMLElement).style.padding).toBe("");
  });
});

describe("tab chooser in a mask card", () => {
  // Four tabs overflow a mask card's width under Larger text, and core's strip
  // scrolls rather than wraps, so the card takes a menu instead.
  it("is a menu of the same four tabs, and the dock keeps the strip", () => {
    const rig = fakeApi();
    activate(rig.api);
    rig.setMask("m1");
    const view = render(<SaturationDensityPanel />);
    expect(screen.queryByRole("tablist")).toBeNull();
    const menu = screen.getByLabelText("Saturation & Density tab") as HTMLSelectElement;
    expect([...menu.options].map((o) => o.textContent)).toEqual(["Global", "Tones", "Slices", "Masks"]);
    expect(menu.value).toBe("global");
    act(() => void fireEvent.change(menu, { target: { value: "masks" } }));
    expect(rig.sliders(view.container).map((s) => s.label)).toContain("White");
    cleanup();
    setup();
    expect(screen.getByRole("tablist")).toBeTruthy();
    expect(screen.queryByLabelText("Saturation & Density tab")).toBeNull();
  });
});

describe("typed values past the track", () => {
  it("clamp to the range and leave the other slices as they were", () => {
    const busy: Params = {
      ...DEFAULT_PARAMS,
      slices: DEFAULT_PARAMS.slices.map((s, i) => (i === 3 ? { ...s, saturation: 0.4 } : s)),
    };
    const { slider, tab, params } = setup(busy);
    tab("Slices");
    act(() => slider("Hue").onChange(200));
    expect(params().slices[0].hue).toBe(180);
    expect(params().slices[3].saturation).toBe(0.4);
    act(() => slider("Hue").onChange(-30));
    expect(params().slices[0].hue).toBe(-30);
    expect(params().slices[3].saturation).toBe(0.4);
  });
});

describe("reset and registration", () => {
  it("resets through the develop store to resetPatch", () => {
    const rig = fakeApi(bagPatch({ ...DEFAULT_PARAMS, vibrance: 0.5 }));
    activate(rig.api);
    rig.panels[0].onReset?.();
    expect(rig.params()).toMatchObject(resetPatch());
    expect(rig.commits).toEqual(["Saturation & Density reset"]);
  });

  it("registers a mask panel that owns every param key", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect(rig.panels).toHaveLength(1);
    expect(rig.panels[0].mask?.owns).toEqual(PARAM_KEYS.map(qualified));
    expect(rig.panels[0].mask?.component).toBe(rig.panels[0].component);
  });

  it("never names the programs it came from", () => {
    const { view, tab } = setup();
    let text = PRESETS.map((p) => p.label).join(" ");
    for (const name of ["Global", "Tones", "Slices", "Masks"]) {
      tab(name);
      text += view.container.textContent ?? "";
      for (const n of view.container.querySelectorAll("[title],[aria-label]")) text += ` ${n.getAttribute("title")} ${n.getAttribute("aria-label")}`;
    }
    expect(text).not.toMatch(/darktable|resolve|ucs|ansel/i);
  });
});
