// The Saturation & Density panel: a preset menu and four tabs. Global and
// Tones hold the chroma, vibrance, saturation and brilliance sliders, Slices
// the per-colour sliders, Masks the saturation formula and the tone masks.
//
// It edits whatever useParamScope hands it: the photo's bag in the dock, a
// mask's in the Masking panel. Every slider writes the whole parameter set
// merged over the live bag, and commits on release, so one drag is one undo
// step. Fractions show as percent: the core slider shows the plain number it
// is given, so the panel scales rather than formats. Labels stay within core's
// 80px label column, so the Masks tab groups its sliders under headings.

import {
  DEFAULT_PARAMS,
  FORMULAS,
  MASK_RANGES,
  SLICE_HUE_LIMIT,
  SLICE_NAMES,
  SLICE_SWATCHES,
  type Formula,
  type Masks,
  type Params,
  type Slice,
  type Tones,
} from "./model";
import { bagPatch, readParams } from "./params";
import { PRESETS } from "./presets";
import { React, api } from "./rt";
import { store, type Tab } from "./store";

const TABS: { value: Tab; label: string }[] = [
  { value: "global", label: "Global" },
  { value: "tones", label: "Tones" },
  { value: "slices", label: "Slices" },
  { value: "masks", label: "Masks" },
];

const FORMULA_OPTIONS = [
  { value: String(FORMULAS.perceptual), label: "Perceptual" },
  { value: String(FORMULAS.jzazbz), label: "JzAzBz" },
];

const FORMULA_TIP = "Perceptual is gentle. JzAzBz is stronger and more subtractive, but heavy saturation can crush saturated blues toward black.";

const TIPS = {
  chroma: "Adds or removes colour at constant luminance (additive).",
  saturation:
    "Subtractive saturation: colours get denser and darker as they saturate. Strongest with the JzAzBz formula, gentler with Perceptual.",
  brilliance: "Brightens or darkens at constant saturation, greys as well as colours. At -100 it goes to black.",
  sliceBrilliance: "Brightens or darkens this colour at constant saturation. At -100 it goes black.",
  vibrance: "Boosts low-chroma colours more than colours that are already colourful.",
} as const;

type Effect = "chroma" | "saturation" | "brilliance";
type Tone = keyof Tones;

const EFFECTS: { key: Effect; title: string }[] = [
  { key: "chroma", title: "Chroma" },
  { key: "saturation", title: "Saturation" },
  { key: "brilliance", title: "Brilliance" },
];

const TONES: { key: Exclude<Tone, "global">; label: string }[] = [
  { key: "shadows", label: "Shadows" },
  { key: "midtones", label: "Midtones" },
  { key: "highlights", label: "Highlights" },
];

const FRACTION = { min: -100, max: 100, step: 1, defaultValue: 0 };

// Rounded only to shed float noise (0.2 × 100 is 20.000000000000004): a
// fraction such as the mask grey fulcrum's 18.45 % must reset exactly.
const percent = (fraction: number): number => Math.round(fraction * 1e6) / 1e4;

// Core's Slider prints its value raw, so the panel hands it one already on the step.
const snap = (v: number, step: number): number =>
  Number((Math.round(v / step) * step).toFixed((String(step).split(".")[1] ?? "").length));

const titleCase = (name: string): string => name[0].toUpperCase() + name.slice(1);

const isNeutral = (s: Slice): boolean => s.hue === 0 && s.chroma === 0 && s.saturation === 0 && s.brilliance === 0;

const withTone = (current: Params, effect: Effect, tone: Tone, percentValue: number): Params => ({
  ...current,
  [effect]: { ...current[effect], [tone]: percentValue / 100 },
});

interface Range {
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export function SaturationDensityPanel() {
  const { Slider } = api.components;
  const { Button, ColourMark, Field, Row, SegmentedControl, Section, Select, Stack } = api.ui;
  const scope = api.develop.useParamScope();
  const tab = store()((s) => s.tab);
  const sliceIndex = store()((s) => s.slice);
  const p = readParams(scope.getParams());
  const live = (): Params => readParams(scope.getParams());
  const apply = (next: Params) => scope.setParams(bagPatch(next));
  const commit = (what: string, detail?: string) => scope.commit(`Saturation & Density: ${what}`, detail ? { detail } : undefined);
  const lastShown = React.useRef(0);
  const t = api.i18n.useT();

  const slider = (
    label: string,
    value: number,
    range: Range,
    write: (value: number, current: Params) => Params,
    what: string,
    tip?: string,
    disabled = false,
    unit = "%",
  ) => (
    <Slider
      key={`${label}-${what}`}
      label={t(label)}
      {...range}
      value={snap(value, range.step)}
      title={tip && t(tip)}
      disabled={disabled}
      onChange={(v) => {
        lastShown.current = v;
        apply(write(v, live()));
      }}
      // Undo's step names and details are stored with the edit, so they stay English.
      onCommit={() => commit(what, `${titleCase(what)} ${lastShown.current}${unit}`)}
    />
  );

  const globalTab = (
    <Stack gap={4}>
      <Stack gap={2}>
        {slider("Chroma", percent(p.chroma.global), FRACTION, (v, c) => withTone(c, "chroma", "global", v), "chroma", TIPS.chroma)}
        {slider("Vibrance", percent(p.vibrance), FRACTION, (v, c) => ({ ...c, vibrance: v / 100 }), "vibrance", TIPS.vibrance)}
        {slider("Saturation", percent(p.saturation.global), FRACTION, (v, c) => withTone(c, "saturation", "global", v), "saturation", TIPS.saturation)}
        {slider("Brilliance", percent(p.brilliance.global), FRACTION, (v, c) => withTone(c, "brilliance", "global", v), "brilliance", TIPS.brilliance)}
      </Stack>
    </Stack>
  );

  const tonesTab = (
    <Stack gap={4}>
      {EFFECTS.map((e) => (
        <Section key={e.key} title={t(e.title)}>
          <Stack gap={2}>
            {TONES.map((tone) =>
              slider(tone.label, percent(p[e.key][tone.key]), FRACTION, (v, c) => withTone(c, e.key, tone.key, v), `${e.key} ${tone.key}`, TIPS[e.key]),
            )}
          </Stack>
        </Section>
      ))}
    </Stack>
  );

  const withSlice = (current: Params, patch: Partial<Slice>): Params => ({
    ...current,
    slices: current.slices.map((s, i) => (i === sliceIndex ? { ...s, ...patch } : s)),
  });
  const slice = p.slices[sliceIndex];
  const sliceName = SLICE_NAMES[sliceIndex];

  const slicesTab = (
    <Stack gap={4}>
      <Row gap={4} wrap>
        {SLICE_NAMES.map((name, i) => {
          const edited = !isNeutral(p.slices[i]);
          return (
            <Button
              key={name}
              size="sm"
              active={i === sliceIndex}
              aria-pressed={i === sliceIndex}
              aria-label={edited ? t("{name} (edited)", { name: t(titleCase(name)) }) : t(titleCase(name))}
              title={t(titleCase(name))}
              onClick={() => store().getState().setSlice(i)}
            >
              <Row gap={4} align="center">
                <ColourMark colour={SLICE_SWATCHES[i]} filled={i === sliceIndex} />
                {edited ? <span style={{ width: 4, height: 4, borderRadius: 2, background: "currentColor", display: "inline-block" }} /> : null}
              </Row>
            </Button>
          );
        })}
      </Row>
      <Stack gap={2}>
        {slider(
          "Hue",
          slice.hue,
          { min: -SLICE_HUE_LIMIT, max: SLICE_HUE_LIMIT, step: 1, defaultValue: 0 },
          (v, c) => withSlice(c, { hue: v }),
          `${sliceName} hue`,
          "Turns this colour toward its neighbour, in degrees.",
          false,
          "°",
        )}
        {slider("Chroma", percent(slice.chroma), FRACTION, (v, c) => withSlice(c, { chroma: v / 100 }), `${sliceName} chroma`, TIPS.chroma)}
        {slider("Saturation", percent(slice.saturation), FRACTION, (v, c) => withSlice(c, { saturation: v / 100 }), `${sliceName} saturation`, TIPS.saturation)}
        {slider("Brilliance", percent(slice.brilliance), FRACTION, (v, c) => withSlice(c, { brilliance: v / 100 }), `${sliceName} brilliance`, TIPS.sliceBrilliance)}
      </Stack>
    </Stack>
  );

  const d = DEFAULT_PARAMS.masks;
  const withMask = (current: Params, patch: Partial<Masks>): Params => ({ ...current, masks: { ...current.masks, ...patch } });
  const percentRange = (key: keyof Masks): Range => ({
    min: MASK_RANGES[key][0] * 100,
    max: MASK_RANGES[key][1] * 100,
    step: key === "maskGreyFulcrum" ? 0.1 : 1,
    defaultValue: percent(d[key]),
  });

  const masksTab = (
    <Stack gap={4}>
      <Field label={t("Saturation formula")}>
        <Select
          ariaLabel={t("Saturation formula")}
          title={t(FORMULA_TIP)}
          value={String(p.formula)}
          options={FORMULA_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))}
          onChange={(v) => {
            apply({ ...live(), formula: Number(v) as Formula });
            commit("formula");
          }}
        />
      </Field>
      <Section title={t("Fall-off")}>
        <Stack gap={2}>
          {slider(
            "Shadows",
            percent(p.masks.shadowsWeight),
            percentRange("shadowsWeight"),
            (v, c) => withMask(c, { shadowsWeight: v / 100 }),
            "shadows fall-off",
            "How softly the shadows mask fades into the midtones.",
          )}
          {slider(
            "Highlights",
            percent(p.masks.highlightsWeight),
            percentRange("highlightsWeight"),
            (v, c) => withMask(c, { highlightsWeight: v / 100 }),
            "highlights fall-off",
            "How softly the highlights mask fades into the midtones.",
          )}
        </Stack>
      </Section>
      <Section title={t("Fulcrum")}>
        <Stack gap={2}>
          {slider(
            "Grey",
            percent(p.masks.maskGreyFulcrum),
            percentRange("maskGreyFulcrum"),
            (v, c) => withMask(c, { maskGreyFulcrum: v / 100 }),
            "mask grey fulcrum",
            "Mask grey fulcrum: the grey level, as a percentage, that divides shadows from highlights in the masks.",
          )}
          {slider(
            "White",
            p.masks.whiteFulcrum,
            { min: MASK_RANGES.whiteFulcrum[0], max: MASK_RANGES.whiteFulcrum[1], step: 0.1, defaultValue: d.whiteFulcrum },
            (v, c) => withMask(c, { whiteFulcrum: v }),
            "white fulcrum",
            "White fulcrum: the white level, in EV, that the Perceptual formula measures brightness against. Not used by JzAzBz.",
            p.formula === FORMULAS.jzazbz,
            " EV",
          )}
        </Stack>
      </Section>
    </Stack>
  );

  const inMask = scope.maskId !== null;
  const setTab = (v: string) => store().getState().setTab(v as Tab);
  const tabs = TABS.map((o) => ({ ...o, label: t(o.label) }));

  // A mask's copy sits in the mask card, which insets its body already. Four
  // tabs overflow that card under Larger text, and core's strip scrolls rather
  // than wraps, so the card picks the tab from a menu.
  return (
    <Stack gap={6} style={inMask ? undefined : { padding: 12 }}>
      <Select
        ariaLabel={t("Saturation & Density preset")}
        value=""
        placeholder={t("Presets")}
        options={PRESETS.map((pr) => ({ value: pr.id, label: t(pr.label) }))}
        onChange={(id) => {
          const preset = PRESETS.find((pr) => pr.id === id);
          if (!preset) return;
          apply(preset.params);
          commit("preset", preset.label);
        }}
      />
      {inMask ? (
        <Select ariaLabel={t("Saturation & Density tab")} value={tab} options={tabs} onChange={setTab} />
      ) : (
        <SegmentedControl size="sm" value={tab} options={tabs} onChange={setTab} />
      )}
      {tab === "global" ? globalTab : null}
      {tab === "tones" ? tonesTab : null}
      {tab === "slices" ? slicesTab : null}
      {tab === "masks" ? masksTab : null}
    </Stack>
  );
}
