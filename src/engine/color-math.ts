export type Rgb = [number, number, number];

const COLOR_FORMS =
  "#rgb, #rrggbb, #rgba, #rrggbbaa, rgb(r g b), oklch(L C H), oklab(L a b), color(srgb r g b) or color(display-p3 r g b), each with an optional `/ alpha`";

/**
 * A color with less chroma than this has no hue, however it was written.
 * Exact hex grays carry rounding noise up to ~4e-8; the least colorful
 * non-gray hex (#feffff) has ~1e-3.
 */
export const NO_HUE_BELOW_CHROMA = 1e-5;

/**
 * A color literal from a definition file. Authoring is not limited to sRGB:
 * `oklch()` reaches colors no hex can name, and `color(display-p3 ...)` names
 * a color in the gamut it was picked in. The parsed color keeps that space —
 * see Color — so nothing is clipped on the way in.
 */
export function parseColor(value: unknown, context: string): Color {
  if (typeof value !== "string") {
    throw new Error(
      `${context}: expected a color, got ${JSON.stringify(value)} (${COLOR_FORMS})`,
    );
  }
  const text = value.trim();

  const hex = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(text);
  if (hex) {
    const digits = (hex[1].length <= 4 ? hex[1].replace(/./g, (d) => d + d) : hex[1]).toLowerCase();
    const alpha = digits.length === 8 ? parseInt(digits.slice(6), 16) / 255 : 1;
    return colorFromHex("#" + digits.slice(0, 6), alpha);
  }

  const call = /^([a-zA-Z-]+)\(([^()]*)\)$/.exec(text);
  if (!call) {
    throw new Error(
      `${context}: cannot read ${JSON.stringify(value)} as a color (${COLOR_FORMS})`,
    );
  }
  const fn = call[1].toLowerCase();
  if (call[2].includes(",")) {
    throw new Error(`${context}: "${text}" separates with a comma — write spaces, as ${spacedSpelling(call[1], call[2])}`);
  }
  const [body, alphaText, ...extra] = call[2].split("/");
  if (extra.length > 0) {
    throw new Error(`${context}: ${JSON.stringify(value)} has more than one \`/\``);
  }
  const alpha =
    alphaText == null ? 1 : component(alphaText, 1, `${context}: alpha`);
  const parts = body.trim().split(/\s+/).filter(Boolean);

  if (fn === "oklch" || fn === "oklab") {
    expectCount(parts, 3, fn, context, value);
    const L = component(parts[0], 1, `${context}: ${fn} L`);
    if (fn === "oklab") {
      return {
        space: "oklab",
        coords: [
          L,
          component(parts[1], 0.4, `${context}: oklab a`),
          component(parts[2], 0.4, `${context}: oklab b`),
        ],
        alpha,
      };
    }
    const C = component(parts[1], 0.4, `${context}: oklch C`);
    const H = angle(parts[2], `${context}: oklch H`);
    return { space: "oklab", coords: oklchToOklab([L, C, H]), alpha };
  }

  // rgba() is CSS's other name for rgb(), and reads the same.
  if (fn === "rgb" || fn === "rgba") {
    expectCount(parts, 3, fn, context, value);
    return {
      space: "srgb",
      coords: parts.map((c, i) => component(c, 255, `${context}: ${fn} channel ${i + 1}`) / 255) as [number, number, number],
      alpha,
    };
  }

  if (fn === "color") {
    const space = parts[0]?.toLowerCase();
    if (space !== "srgb" && space !== "display-p3") {
      throw new Error(
        `${context}: color() space must be srgb or display-p3, got ${JSON.stringify(parts[0] ?? "")}`,
      );
    }
    const channels = parts.slice(1);
    expectCount(channels, 3, `color(${space} ...)`, context, value);
    return {
      space,
      coords: channels.map((c, i) =>
        component(c, 1, `${context}: ${space} channel ${i + 1}`),
      ) as [number, number, number],
      alpha,
    };
  }

  throw new Error(
    `${context}: unknown color function "${fn}" in ${JSON.stringify(value)} (${COLOR_FORMS})`,
  );
}

/** A call written with commas, as the grammar spells it: spaces, and a color's alpha after `/` as CSS has it. */
export function spacedSpelling(name: string, inside: string): string {
  const parts = inside.split(",").map((part) => part.trim());
  if ((name === "rgb" || name === "rgba") && parts.length === 4) {
    return `rgb(${parts.slice(0, 3).join(" ")} / ${parts[3]})`;
  }
  return `${name}(${parts.join(" ")})`;
}

function expectCount(
  parts: string[],
  n: number,
  fn: string,
  context: string,
  value: string,
): void {
  if (parts.length !== n) {
    throw new Error(
      `${context}: ${fn} takes ${n} components, got ${parts.length} in ${JSON.stringify(value)}`,
    );
  }
}

/** A number, or a percentage of `full` — CSS lets either stand in most slots. */
function component(text: string, full: number, context: string): number {
  const raw = text.trim();
  if (raw.toLowerCase() === "none") return 0;
  const pct = raw.endsWith("%");
  const n = Number(pct ? raw.slice(0, -1) : raw);
  if (raw === "" || !Number.isFinite(n)) {
    throw new Error(`${context}: expected a number, got ${JSON.stringify(raw)}`);
  }
  return pct ? (n / 100) * full : n;
}

function angle(text: string, context: string): number {
  const raw = text.trim().toLowerCase();
  if (raw === "none") return 0;
  const n = Number(raw.endsWith("deg") ? raw.slice(0, -3) : raw);
  if (!Number.isFinite(n)) {
    throw new Error(`${context}: expected an angle, got ${JSON.stringify(text)}`);
  }
  return n;
}

export function hexToRgb(hex: string): Rgb {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

export function rgbToHex(rgb: Rgb): string {
  return (
    "#" +
    rgb
      .map((c) =>
        Math.max(0, Math.min(255, roundChannel(c)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** Channels round half-up. No snapping: a color formatted in its own space
 * never round-trips, so there is no float noise to snap away. */
export function roundChannel(c: number): number {
  return Math.round(c);
}

/**
 * A color carrying an alpha, for a value that will be composited by
 * something else. One implementation because four had already drifted —
 * three algorithms and the resolver each formatted this, and they disagreed
 * about whether the alpha arrived as a percent or a fraction.
 */
export function translucent(rgb: Rgb, alphaPercent: number): string {
  const [r, g, b] = rgb.map((c) => Math.max(0, Math.min(255, roundChannel(c))));
  return `rgba(${r}, ${g}, ${b}, ${alphaPercent / 100})`;
}

export function alphaComposite(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return fg.map((f, i) => alpha * f + (1 - alpha) * bg[i]) as Rgb;
}

function srgbToLinear(c: number): number {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(c: number): number {
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
}

/**
 * Only the forward matrices are written down; the reverse pair is derived by
 * inverting them. Published OKLab matrices are rounded independently in each
 * direction, so forward-then-back drifts by about 1e-7 relative — invisible
 * on integer channels, fatal exactly on a half-way boundary, where 229.5
 * comes back as 229.49997 and rounds the wrong way.
 */
const RGB_TO_LMS: M3 = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969566],
  [0.0883024619, 0.2817188376, 0.6299787005],
];
const LMS_TO_OKLAB: M3 = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
];
const LMS_TO_RGB = invert(RGB_TO_LMS);
const OKLAB_TO_LMS = invert(LMS_TO_OKLAB);

function linearRgbToOklab(rgb: Rgb): [number, number, number] {
  const lms = matmul(RGB_TO_LMS, rgb).map(Math.cbrt) as Rgb;
  return matmul(LMS_TO_OKLAB, lms);
}

function oklabToLinearRgb(lab: [number, number, number]): Rgb {
  const lms = matmul(OKLAB_TO_LMS, lab).map((c) => c ** 3) as Rgb;
  return matmul(LMS_TO_RGB, lms);
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  let r = a + t * d;
  if (r < 0) r += 360;
  if (r >= 360) r -= 360;
  return r;
}

/** The color's OKLCH hue, or null when its chroma is too low to have one. */
export function hueOf(color: Color): number | null {
  const [, C, h] = oklabToOklch(toOklab(color));
  return C < NO_HUE_BELOW_CHROMA ? null : h;
}

/**
 * Blend `from` → `to` at t in OKLCH. L and C move linearly; hue is held at
 * `heldHue` and drifts hueShift% of the way toward the natural interpolated
 * hue. A color with no hue takes the other's.
 */
export function blendOklch(
  from: Color,
  to: Color,
  t: number,
  heldHue: number,
  hueShift: number,
): Color {
  const [L1, C1] = oklabToOklch(toOklab(from));
  const [L2, C2] = oklabToOklch(toOklab(to));
  const h1 = hueOf(from);
  const h2 = hueOf(to);
  const naturalHue = h1 == null ? (h2 ?? heldHue) : h2 == null ? h1 : lerpAngle(h1, h2, t);
  const h = lerpAngle(heldHue, naturalHue, hueShift / 100);
  return colorFromExtendedChannels(
    oklabToLinearRgb(oklchToOklab([L1 + t * (L2 - L1), Math.max(0, C1 + t * (C2 - C1)), h])).map(
      extendedLinearToEncoded,
    ) as Rgb,
    "srgb",
  );
}

/**
 * The numbers a composite averages. Each gives a different color for the same
 * inputs — 50% black over white is #808080 in encoded sRGB, #bcbcbc in linear
 * light, #636363 in OKLab — so an algorithm picks one as part of what it means.
 */
export type MixSpace = "srgb" | "display-p3" | "linear" | "oklab";

/**
 * Lays `layer` over `ground` at `alpha`, averaging in `space`'s numbers. The
 * encoded spaces extend past 0–255, so a color outside them is carried rather
 * than clipped.
 */
export function composite(layer: Color, ground: Color, alpha: number, space: MixSpace): Color {
  if (space === "oklab") {
    return colorFromOklab(mixChannels(toOklab(layer), toOklab(ground), alpha));
  }
  if (space === "linear") {
    const mixed = mixChannels(oklabToLinearRgb(toOklab(layer)), oklabToLinearRgb(toOklab(ground)), alpha);
    return colorFromOklab(linearRgbToOklab(mixed));
  }
  return colorFromExtendedChannels(
    alphaComposite(extendedChannels(layer, space), extendedChannels(ground, space), alpha),
    space,
  );
}

function mixChannels(layer: Rgb, ground: Rgb, alpha: number): Rgb {
  return layer.map((c, i) => alpha * c + (1 - alpha) * ground[i]) as Rgb;
}

/** Encoded channels 0..255 in `gamut`, unclamped. A color authored in that gamut gives its channels untouched. */
function extendedChannels(color: Color, gamut: Gamut): Rgb {
  if (color.space === gamut) return color.coords.map((c) => c * 255) as Rgb;
  return oklabToLinear(toOklab(color), gamut).map(extendedLinearToEncoded) as Rgb;
}

function extendedLinearToEncoded(c: number): number {
  return Math.sign(c) * linearToSrgb(Math.abs(c));
}

/** Channels inside 0..255 stay in `gamut`, so their bytes are exact; anything wider is kept as OKLab. */
function colorFromExtendedChannels(rgb: Rgb, gamut: Gamut): Color {
  if (rgb.every((c) => c >= 0 && c <= 255)) return colorFromRgb(rgb, gamut);
  return colorFromOklab(
    linearToOklab(rgb.map((c) => Math.sign(c) * srgbToLinear(Math.abs(c))) as Rgb, gamut),
  );
}

/** Perceptual distance between two opaque colors in OKLAB (0 = identical, ~1 = black↔white). */
export function oklabDeltaE(hexA: string, hexB: string): number {
  const [L1, a1, b1] = linearRgbToOklab(
    hexToRgb(hexA).map(srgbToLinear) as Rgb,
  );
  const [L2, a2, b2] = linearRgbToOklab(
    hexToRgb(hexB).map(srgbToLinear) as Rgb,
  );
  return Math.sqrt((L1 - L2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2);
}

// ---- gamuts -------------------------------------------------------------
// A gamut is which colors exist; OKLab is unbounded and holds any of them.
// Everything below is about landing an OKLab color in a real display space.

export type Gamut = "srgb" | "display-p3";

/** What a hex in a definition means. Hex that browsers or Figma read is sRGB whatever this says. */
export const HEX_SPACE: Gamut = "srgb";

export type Oklab = [number, number, number];
export type Oklch = [number, number, number];

/**
 * Both matrices are derived from primaries and a shared white point rather
 * than pasted from a table: rounded published matrices do not share an exact
 * white point, so white lands at 1.00013 in the other space and every
 * in-gamut check near white becomes a coin toss.
 */
const PRIMARIES: Record<Gamut, { r: XY; g: XY; b: XY }> = {
  srgb: { r: [0.64, 0.33], g: [0.3, 0.6], b: [0.15, 0.06] },
  "display-p3": { r: [0.68, 0.32], g: [0.265, 0.69], b: [0.15, 0.06] },
};
const D65: XY = [0.3127, 0.329];

type XY = [number, number];
type M3 = number[][];

function xyzOf([x, y]: XY): [number, number, number] {
  return [x / y, 1, (1 - x - y) / y];
}

function invert(m: M3): M3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [C / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}

function toXyzMatrix(gamut: Gamut): M3 {
  const { r, g, b } = PRIMARIES[gamut];
  const cols = [xyzOf(r), xyzOf(g), xyzOf(b)];
  const m: M3 = [0, 1, 2].map((row) => cols.map((c) => c[row]));
  const scale = matmul(invert(m), xyzOf(D65));
  return m.map((row) => row.map((v, i) => v * scale[i]));
}

const TO_XYZ: Record<Gamut, M3> = {
  srgb: toXyzMatrix("srgb"),
  "display-p3": toXyzMatrix("display-p3"),
};

const FROM_XYZ: Record<Gamut, M3> = {
  srgb: invert(TO_XYZ.srgb),
  "display-p3": invert(TO_XYZ["display-p3"]),
};

function matmul(m: number[][], v: number[]): [number, number, number] {
  return m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Rgb;
}

/** Display-P3 uses the sRGB transfer function; only the primaries differ. */
export function oklabToLinear(lab: Oklab, gamut: Gamut): Rgb {
  const srgbLinear = oklabToLinearRgb(lab);
  if (gamut === "srgb") return srgbLinear;
  return matmul(FROM_XYZ[gamut], matmul(TO_XYZ.srgb, srgbLinear));
}

export function linearToOklab(linear: Rgb, gamut: Gamut): Oklab {
  if (gamut === "srgb") return linearRgbToOklab(linear);
  return linearRgbToOklab(matmul(FROM_XYZ.srgb, matmul(TO_XYZ[gamut], linear)));
}

export function oklabToOklch([L, a, b]: Oklab): Oklch {
  return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}

export function oklchToOklab([L, C, h]: Oklch): Oklab {
  const r = (h * Math.PI) / 180;
  return [L, C * Math.cos(r), C * Math.sin(r)];
}

/** Does this color exist in that display space at all? */
export function inGamut(lab: Oklab, gamut: Gamut, epsilon = 1e-6): boolean {
  return oklabToLinear(lab, gamut).every(
    (c) => c >= -epsilon && c <= 1 + epsilon,
  );
}

/**
 * CSS Color 4 gamut mapping: hold lightness and hue, reduce chroma until the
 * color fits. Naive per-channel clipping shifts hue instead, which is why
 * an over-saturated red clips toward orange.
 */
export function gamutMap(lab: Oklab, gamut: Gamut): Oklab {
  if (inGamut(lab, gamut)) return lab;
  const [L, C, h] = oklabToOklch(lab);
  if (L >= 1) return [1, 0, 0];
  if (L <= 0) return [0, 0, 0];
  let lo = 0;
  let hi = C;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToOklab([L, mid, h]), gamut)) lo = mid;
    else hi = mid;
  }
  return oklchToOklab([L, lo, h]);
}

/** The most chroma this gamut can hold at a given lightness and hue. */
export function maxChroma(L: number, h: number, gamut: Gamut): number {
  let lo = 0;
  let hi = 0.5;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToOklab([L, mid, h]), gamut)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Encoded channels 0..1 in the target gamut, gamut-mapped if it must be. */
export function encodeIn(lab: Oklab, gamut: Gamut): [Rgb, boolean] {
  const clipped = !inGamut(lab, gamut);
  const linear = oklabToLinear(clipped ? gamutMap(lab, gamut) : lab, gamut);
  return [
    linear.map((c) => Math.min(1, Math.max(0, linearToSrgb(c) / 255))) as Rgb,
    clipped,
  ];
}

export function formatHex(lab: Oklab): string {
  return rgbToHex(encodeIn(lab, HEX_SPACE)[0].map((c) => c * 255) as Rgb);
}

export function formatIn(lab: Oklab, gamut: Gamut): string {
  const [channels] = encodeIn(lab, gamut);
  if (gamut === "srgb") return rgbToHex(channels.map((c) => c * 255) as Rgb);
  const parts = channels
    .map((c) => c.toFixed(4).replace(/0+$/, "").replace(/\.$/, "") || "0")
    .join(" ");
  return `color(display-p3 ${parts})`;
}

/** Encoded channels 0..1 in a gamut → OKLab. The inverse of encodeIn. */
export function encodedToOklab(channels: Rgb, gamut: Gamut): Oklab {
  return linearToOklab(
    channels.map((c) => srgbToLinear(c * 255)) as Rgb,
    gamut,
  );
}

export function hexToOklab(hex: string): Oklab {
  return linearRgbToOklab(hexToRgb(hex).map(srgbToLinear) as Rgb);
}

// ---- Color: tagged with the space it was authored in ---------------------

/**
 * A color keeps the space it arrived in and converts only when something
 * asks for a different one. Canonicalizing everything up front looks tidier
 * but manufactures round trips: an sRGB color emitted as sRGB would convert
 * out and back for no reason, and a value landing exactly on a half-way
 * boundary — #ff0000 at 10% over white is exactly 229.5 — then rounds
 * whichever way the float noise fell.
 *
 * `coords` are encoded channels 0..1 for the RGB spaces, and L/a/b for oklab.
 */
export type ColorSpace = Gamut | "oklab";

export type Color = {
  space: ColorSpace;
  coords: [number, number, number];
  alpha: number;
};

export function colorFromHex(hex: string, alpha = 1): Color {
  return {
    space: HEX_SPACE,
    coords: hexToRgb(hex).map((c) => c / 255) as Rgb,
    alpha,
  };
}

/** From channels 0..255 in a gamut, the form the ramp algorithms work in. */
export function colorFromRgb(
  rgb: Rgb,
  space: Gamut = "srgb",
  alpha = 1,
): Color {
  return { space, coords: rgb.map((c) => c / 255) as Rgb, alpha };
}

export function colorFromOklab(lab: Oklab, alpha = 1): Color {
  return { space: "oklab", coords: lab, alpha };
}

export function isOpaque(color: Color): boolean {
  return color.alpha >= 1;
}

export function toOklab(color: Color): Oklab {
  if (color.space === "oklab") return color.coords;
  return encodedToOklab(color.coords, color.space);
}

/** Converts if the space differs; returns the color untouched if it does not. */
export function convert(color: Color, space: ColorSpace): Color {
  if (color.space === space) return color;
  const lab = toOklab(color);
  if (space === "oklab") return { space, coords: lab, alpha: color.alpha };
  const [coords] = encodeIn(lab, space);
  return { space, coords, alpha: color.alpha };
}

/** True when the target has to reduce chroma to hold this color. */
export function needsMapping(color: Color, gamut: Gamut): boolean {
  if (color.space === gamut) return false;
  return !inGamut(toOklab(color), gamut);
}

/**
 * Render a color for one target. A color already in the target space is
 * formatted straight from its own coordinates — no conversion, so no drift.
 */
export function formatColor(color: Color, gamut: Gamut): string {
  const { coords, alpha } = convert(color, gamut);
  if (gamut === "srgb") {
    const rgb = coords.map((c) => c * 255) as Rgb;
    return alpha >= 1 ? rgbToHex(rgb) : translucent(rgb, alpha * 100);
  }
  const parts = coords
    .map((c) =>
      Math.max(0, Math.min(1, c))
        .toFixed(4)
        .replace(/0+$/, "")
        .replace(/\.$/, "") || "0",
    )
    .join(" ");
  return `color(display-p3 ${parts}${alpha >= 1 ? "" : ` / ${Number(alpha.toFixed(4))}`})`;
}

/**
 * Encoded channels 0..255 in a gamut — the form the ramp arithmetic works in.
 * A color already in that gamut comes back at its authored bytes exactly.
 */
export function channelsIn(color: Color, gamut: Gamut): Rgb {
  return convert(color, gamut).coords.map((c) => c * 255) as Rgb;
}

/**
 * A color as a definition writes it: hex when sRGB holds it, because hex is
 * what people read and a hex step is far below what an eye can tell apart,
 * with an alpha as its last pair; `oklch()` when sRGB does not hold it.
 */
export function formatAuthored(lab: Oklab, alpha = 1): string {
  if (inGamut(lab, HEX_SPACE)) {
    if (alpha >= 1) return formatHex(lab);
    return formatHex(lab) + Math.round(Math.max(0, alpha) * 255).toString(16).padStart(2, "0");
  }
  const [L, C, H] = oklabToOklch(lab);
  const short = (n: number, digits: number) => String(Number(n.toFixed(digits)));
  const body = `${short(L, 4)} ${short(C, 4)} ${short(C < NO_HUE_BELOW_CHROMA ? 0 : H, 2)}`;
  return alpha >= 1 ? `oklch(${body})` : `oklch(${body} / ${short(alpha, 4)})`;
}

// ---- tone: CIELAB L*, which is a function of luminance alone ---------------

/** Relative luminance (CIE Y, white = 1): what contrast ratios are computed from. */
export function luminanceOf(lab: Oklab): number {
  const [r, g, b] = oklabToLinearRgb(lab);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio of a color on a ground, 1 to 21. A translucent color is measured as it lands on the ground. */
export function contrastRatio(color: Color, ground: Color): number {
  const landed = isOpaque(color) ? color : composite(color, ground, color.alpha, "srgb");
  const [lighter, darker] = [luminanceOf(toOklab(landed)), luminanceOf(toOklab(ground))].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

/** The luminance a tone (CIELAB L*, 0–100) stands for. */
export function luminanceOfTone(tone: number): number {
  return tone > 8 ? ((tone + 16) / 116) ** 3 : tone / (24389 / 27);
}

/** A color's tone (CIELAB L*, 0–100). */
export function toneOf(lab: Oklab): number {
  const y = luminanceOf(lab);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : y * (24389 / 27);
}

/**
 * The color at a tone, holding OKLCH hue and as much of `chroma` as `gamut`
 * allows there. A tone fixes a luminance; this finds the OKLab lightness at
 * which the color has it.
 */
export function colorAtTone(tone: number, chroma: number, hue: number, gamut: Gamut): Oklab {
  if (tone <= 0) return [0, 0, 0];
  if (tone >= 100) return [1, 0, 0];
  const target = luminanceOfTone(tone);
  const at = (L: number) => oklchToOklab([L, Math.min(chroma, maxChroma(L, hue, gamut)), hue]);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (luminanceOf(at(mid)) < target) lo = mid;
    else hi = mid;
  }
  return at((lo + hi) / 2);
}
