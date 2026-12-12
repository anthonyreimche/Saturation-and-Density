# Saturation & Density

A Safelight extension for colour that gets denser as it gets more saturated, not just brighter and louder. It works on saturation, chroma, vibrance and brilliance by tone, and adds colour slices of its own.

## What it does

The panel has a Presets menu and four tabs (Global, Tones, Slices, Masks).

- **Global**: Chroma, Vibrance, Saturation and Brilliance for the whole image.
- **Tones**: the same Chroma, Saturation and Brilliance, separately for Shadows, Midtones and Highlights.
- **Slices**: Red, Yellow, Green, Cyan, Blue, Magenta and Skin, each with Hue (degrees), Chroma, Saturation and Brilliance. A dot marks a slice you have changed. With every slice at zero the result is identical to the tabs above.
- **Masks**: the saturation formula, the shadows and highlights fall-off (Fall-off), and the mask grey fulcrum and white fulcrum (Fulcrum).

The three effects differ:

- **Chroma** adds or removes colour at constant luminance (additive).
- **Saturation** is subtractive: colours get denser and darker as they saturate.
- **Brilliance** brightens or darkens at constant saturation, greys as well as colours. Under Perceptual it works like an exposure change: shadows and highlights get the same gain. At -100 the image (or the tone or slice it acts on) goes to black.
- **Vibrance** boosts low-chroma colours more than colours that are already colourful.

### The two formulas

Saturation and Brilliance rotate each colour in a lightness and chroma plane. **Perceptual** is gentle and the default. **JzAzBz** is stronger and more subtractive, but heavy saturation can crush saturated blues toward black. The white fulcrum only affects Perceptual, so it is disabled under JzAzBz.

## Things to know

- The extension runs in Safelight's scene-linear phase. Unless the display transform sets `skipToneShoulder`, it sees highlights that the tone shoulder has already rolled off, so it acts on bright highlights after they have been compressed.
- The first nudge of any control turns on gamut mapping, which can shift very saturated colours a little.

## Languages

From 1.2.0, on Safelight 3.2.11 or newer, the panel follows Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names stay in English, because they are saved with the edit.

## Credits

The chroma, vibrance, saturation, brilliance and mask maths are ported from darktable's color balance rgb (Aurélien Pierre and the darktable developers). Perceptual brilliance departs from it on purpose: darktable scales UCS lightness, which tops out as luminance grows, so bright areas gained far more than dark ones and bloomed to white; here brilliance scales compressed luminance instead. The colour slices are original to this extension.

## Licence

GPL-3.0-or-later. See `LICENSE`.
