/**
 * The restaurant's own colour as the app's accent.
 *
 * The web admin lets a restaurant pick any `#rrggbb` for its booking page
 * (`restaurants.primary_color`). The app uses it for the filled brand
 * surfaces (primary buttons, the hero card, the selected day) and for brand
 * text and outlines, but only after bending it until text stays readable:
 *
 * - `primary` and `primaryContainer` carry white text, also the slightly
 *   transparent white of secondary lines, so they are darkened until that
 *   reaches 4.5:1. A pale yellow becomes a dark ochre.
 * - `accent` is text and icons on the app's surfaces, so it is darkened
 *   (light scheme) or lightened (dark scheme) until it reaches 4.5:1 on
 *   every surface it is used on, including its own tint behind a selected
 *   row.
 *
 * Status colours and the calendar tint are not touched: green for
 * confirmed, amber for open and so on mean the same in every restaurant.
 *
 * This file has no imports on purpose: `e2e/contrast.mjs` loads it to check
 * a spread of colours against the same targets.
 */

export interface BrandTokens {
  primary: string;
  primaryContainer: string;
  accent: string;
  accentContainer: string;
}

export type Rgb = [number, number, number];

export function parseHex(hex: string | null | undefined): Rgb | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec((hex ?? '').trim());
  if (!m) return null;
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

export function toHex([r, g, b]: Rgb): string {
  const h = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** The colour as it is stored: whole numbers per channel. */
function snap(c: Rgb): Rgb {
  return [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])];
}

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

/** `color` moved towards `towards` in small steps until `ok` accepts it. */
function until(color: Rgb, towards: Rgb, ok: (c: Rgb) => boolean): Rgb {
  let out = snap(color);
  for (let t = 0; t <= 1.0001; t += 0.01) {
    out = snap(mix(color, towards, t));
    if (ok(out)) return out;
  }
  return out;
}

/** Text contrast the tokens are bent to. A little above 4.5 for rounding. */
export const BRAND_TEXT_TARGET = 4.6;

/** Opacity of the muted white on filled surfaces (`onPrimaryMuted`). */
const MUTED_WHITE: Record<'light' | 'dark', number> = { light: 0.78, dark: 0.8 };
/** Opacity of the accent tint behind a selected row (`accentContainer`). */
const TINT: Record<'light' | 'dark', number> = { light: 0.08, dark: 0.14 };

/** The surfaces brand text sits on, per scheme (lib/theme.ts). */
const SURFACES: Record<'light' | 'dark', Rgb[]> = {
  light: [
    [247, 249, 251], // surface
    [255, 255, 255], // surfaceBright, surfaceContainerLowest
    [240, 244, 247], // surfaceContainerLow
    [221, 227, 232], // surfaceContainerHigh (selected row)
  ],
  dark: [
    [15, 20, 22], // surface
    [22, 28, 31], // surfaceBright
    [26, 33, 36], // surfaceContainerLowest
    [32, 40, 44], // surfaceContainerLow
    [46, 56, 61], // surfaceContainerHigh (selected row)
  ],
};
/** The card a tinted row lies on. */
const CARD: Record<'light' | 'dark', Rgb> = { light: [255, 255, 255], dark: [26, 33, 36] };

/**
 * Brand tokens for `hex` in the given scheme, or null when `hex` is not a
 * colour. A grey or near-black colour still works: it just gives a neutral
 * accent.
 */
export function brandTokens(hex: string | null | undefined, scheme: 'light' | 'dark'): BrandTokens | null {
  const base = parseHex(hex);
  if (!base) return null;

  // Filled surfaces: white text and its muted variant must both read.
  const carriesWhite = (c: Rgb) => contrast(mix(c, WHITE, MUTED_WHITE[scheme]), c) >= BRAND_TEXT_TARGET;
  const primary = until(base, BLACK, carriesWhite);
  // The gradient's second stop: a little lighter where that still reads.
  const container = until(mix(primary, WHITE, 0.12), BLACK, carriesWhite);

  // Text on surfaces, and on its own tint over a card.
  const readsOnSurfaces = (c: Rgb) =>
    SURFACES[scheme].every((bg) => contrast(c, bg) >= BRAND_TEXT_TARGET) &&
    contrast(c, mix(CARD[scheme], c, TINT[scheme])) >= BRAND_TEXT_TARGET;
  const accent = until(base, scheme === 'light' ? BLACK : WHITE, readsOnSurfaces);

  return {
    primary: toHex(primary),
    primaryContainer: toHex(container),
    accent: toHex(accent),
    accentContainer: `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${TINT[scheme]})`,
  };
}
