// Saturation & Density in the interface's language (Safelight 3.2.11, #326).
// Its text is keyed by the English: the panel reads it through api.i18n, and
// what it registers (the panel's title) Safelight translates under the same
// key. Every locale file translates every key the extension shows.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { activate } from "../src/index";
import { DEFAULT_PARAMS } from "../src/model";
import { SaturationDensityPanel } from "../src/Panel";
import { bagPatch } from "../src/params";
import { React } from "../src/rt";
import { store, type Tab } from "../src/store";
import manifest from "../safelight.json";
import { fakeApi } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const TABS: Tab[] = ["global", "tones", "slices", "masks"];
const EDITED_SLICE = { ...DEFAULT_PARAMS, slices: DEFAULT_PARAMS.slices.map((s, i) => (i === 1 ? { ...s, chroma: 0.2 } : s)) };

afterEach(cleanup);

/** Every key Saturation & Density shows: what it registers, and what its panel
 *  asks for on every tab, in the dock and in a mask, with a slice edited. */
function shownKeys(): Set<string> {
  const keys = new Set<string>([manifest.name]);
  for (const mask of [null, "m1"]) {
    const rig = fakeApi(bagPatch(EDITED_SLICE));
    activate(rig.api);
    for (const p of rig.panels) keys.add(p.title);
    rig.setMask(mask);
    for (const tab of TABS) {
      store().getState().setTab(tab);
      render(<SaturationDensityPanel />);
      cleanup();
    }
    for (const k of rig.asked) keys.add(k);
  }
  return keys;
}

describe("Saturation & Density in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", () => {
    const keys = [...shownKeys()].sort();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("labels its tabs, sliders and slices in the language in use, and keeps Undo's step names in English", () => {
    const de = locale("de");
    const rig = fakeApi(bagPatch(EDITED_SLICE), { language: "de", messages: de });
    activate(rig.api);
    const view = render(<SaturationDensityPanel />);
    expect(rig.sliders(view.container).map((s) => s.label)).toContain(de.Vibrance);
    act(() => void fireEvent.click(screen.getByRole("tab", { name: de.Slices })));
    expect(screen.getByRole("button", { name: `${de.Yellow} (bearbeitet)` })).toBeTruthy();
    const hue = rig.sliders(view.container).find((s) => s.label === de.Hue);
    hue?.onChange(10);
    hue?.onCommit?.();
    expect(rig.commits).toEqual(["Saturation & Density: red hue"]);
  });
});
