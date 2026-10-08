// Checks the text/background pairs of both palettes in lib/theme.ts against
// WCAG contrast ratios.
//
//   node e2e/contrast.mjs
//
// Body text needs 4.5:1. Large or bold text, icons and the status ribbon
// need 3:1. Exits with 1 when a pair is below its target. Also checks the
// tokens lib/brand.ts derives from a restaurant's own colour.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = readFileSync(fileURLToPath(new URL('../lib/theme.ts', import.meta.url)), 'utf8');

function palette(name) {
  const block = source.match(new RegExp(`export const ${name}: Palette = \\{([\\s\\S]*?)\\n\\};`));
  if (!block) throw new Error(`palette ${name} not found in lib/theme.ts`);
  const out = {};
  for (const m of block[1].matchAll(/^\s*(\w+): '([^']+)',/gm)) out[m[1]] = m[2];
  return out;
}

function rgb(value, under) {
  let m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (m) return m.slice(1).map((h) => parseInt(h, 16));
  m = /^rgba?\(([^)]+)\)$/.exec(value);
  if (!m) throw new Error(`cannot read colour ${value}`);
  const [r, g, b, a = 1] = m[1].split(',').map((n) => Number(n.trim()));
  if (a >= 1 || !under) return [r, g, b];
  // A translucent colour is judged on the surface it sits on.
  const base = rgb(under);
  return [r, g, b].map((c, i) => c * a + base[i] * (1 - a));
}

function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(fg, bg, card) {
  // A translucent background sits on a card; translucent text on that result.
  const [r, g, b] = rgb(bg, card);
  const solid = '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
  const x = luminance(rgb(fg, solid));
  const y = luminance([r, g, b]);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// [text token, background token, minimum ratio]
const PAIRS = [
  ['onSurface', 'surface', 4.5],
  ['onSurface', 'surfaceContainerLowest', 4.5],
  ['onSurface', 'surfaceContainerLow', 4.5],
  ['onSurface', 'surfaceContainerHigh', 4.5],
  ['onSurface', 'surfaceBright', 4.5],
  ['onSurface', 'planCanvas', 4.5],
  ['onSurfaceVariant', 'surface', 4.5],
  ['onSurfaceVariant', 'surfaceContainerLowest', 4.5],
  ['onSurfaceVariant', 'surfaceContainerLow', 4.5],
  ['onSurfaceVariant', 'planCanvas', 4.5],
  ['outline', 'surface', 4.5],
  ['outline', 'surfaceContainerLowest', 4.5],
  ['outline', 'surfaceBright', 4.5],
  ['accent', 'surface', 4.5],
  ['accent', 'surfaceContainerLowest', 4.5],
  ['accent', 'surfaceBright', 4.5],
  ['accent', 'accentContainer', 4.5],
  ['onPrimary', 'primary', 4.5],
  ['onPrimary', 'primaryContainer', 4.5],
  ['onPrimaryMuted', 'primary', 4.5],
  ['onPrimaryMuted', 'primaryContainer', 4.5],
  ['error', 'surface', 4.5],
  ['error', 'surfaceContainerLowest', 4.5],
  ['onErrorContainer', 'errorContainer', 4.5],
  ['onWarningContainer', 'warningContainer', 4.5],
  ['onSuccessContainer', 'successContainer', 4.5],
  ['inverseOnSurface', 'inverseSurface', 4.5],
  ['onSurface', 'heatSoftest', 4.5],
  ['onSurface', 'heatSoftMax', 4.5],
  ['onHeatStrong', 'heatStrongMin', 4.5],
  ['onHeatStrong', 'heatStrongMax', 4.5],
  ['statusConfirmed', 'surfaceContainerLowest', 4.5],
  ['statusPending', 'surfaceContainerLowest', 4.5],
  ['statusSeated', 'surfaceContainerLowest', 4.5],
  ['statusCancelled', 'surfaceContainerLowest', 4.5],
  ['statusNoShow', 'surfaceContainerLowest', 4.5],
  ['statusCompleted', 'surfaceContainerLowest', 4.5],
  ['statusConfirmed', 'surface', 4.5],
  ['statusPending', 'surface', 4.5],
  ['statusSeated', 'surface', 4.5],
  ['planWall', 'planCanvas', 3],
  ['tertiary', 'surfaceContainerLowest', 3],
];

let failures = 0;
for (const name of ['lightColors', 'darkColors']) {
  const p = palette(name);
  // Calendar tints at the ends of both ranges of heatColor() in lib/theme.ts.
  p.heatSoftest = `rgba(${p.heatRgb}, 0.12)`;
  p.heatSoftMax = `rgba(${p.heatRgb}, 0.42)`;
  p.heatStrongMin = `rgba(${p.heatRgb}, 0.72)`;
  p.heatStrongMax = `rgba(${p.heatRgb}, 0.9)`;
  console.log(`\n${name}`);
  for (const [fg, bg, min] of PAIRS) {
    const value = ratio(p[fg], p[bg], p.surfaceContainerLowest);
    const ok = value >= min;
    if (!ok) failures++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${value.toFixed(2).padStart(5)} (min ${min})  ${fg} on ${bg}`);
  }
}
// ── The restaurant's own colour as accent (lib/brand.ts) ───────────
//
// Any colour a restaurant can pick in the web admin is bent into tokens
// that must meet the same targets on the same surfaces. Checked for the
// colours of the seeded restaurants and for the extremes.
const { brandTokens } = await import('../lib/brand.ts');

const BRAND_COLOURS = [
  '#14422b', '#0f4c5c', '#7a4a21', '#2f6b3a', '#b8860b', '#c2553f', '#d9477a', '#2e7d4f',
  '#8c2f1b', '#b22222', '#6b1f3a',
  // Extremes: white, black, pure and pale colours, a mid grey.
  '#ffffff', '#000000', '#ffff00', '#00ffff', '#ff00ff', '#ff0000', '#00ff00', '#0000ff',
  '#f5f5dc', '#ffe4e1', '#808080', '#1a1a1a',
];

const BRAND_PAIRS = [
  ['accent', 'surface', 4.5],
  ['accent', 'surfaceContainerLowest', 4.5],
  ['accent', 'surfaceContainerLow', 4.5],
  ['accent', 'surfaceContainerHigh', 4.5],
  ['accent', 'surfaceBright', 4.5],
  ['accent', 'accentContainer', 4.5],
  ['onPrimary', 'primary', 4.5],
  ['onPrimary', 'primaryContainer', 4.5],
  ['onPrimaryMuted', 'primary', 4.5],
  ['onPrimaryMuted', 'primaryContainer', 4.5],
];

let brandFailures = 0;
let brandChecks = 0;
for (const [name, scheme] of [['lightColors', 'light'], ['darkColors', 'dark']]) {
  const base = palette(name);
  for (const hex of BRAND_COLOURS) {
    const tokens = brandTokens(hex, scheme);
    if (!tokens) throw new Error(`brandTokens returned nothing for ${hex}`);
    const p = { ...base, ...tokens };
    for (const [fg, bg, min] of BRAND_PAIRS) {
      brandChecks++;
      const value = ratio(p[fg], p[bg], p.surfaceContainerLowest);
      if (value < min) {
        brandFailures++;
        console.log(
          `  FAIL ${value.toFixed(2).padStart(5)} (min ${min})  ${scheme} ${hex}: ${fg} ${p[fg]} on ${bg} ${p[bg]}`,
        );
      }
    }
  }
}
console.log(
  `\nrestaurant colours: ${BRAND_COLOURS.length} colours x 2 schemes, ${brandChecks} pairs, ${brandFailures} below the target`,
);
for (const hex of ['#0f4c5c', '#b8860b', '#ffff00']) {
  console.log(`  ${hex} -> light ${JSON.stringify(brandTokens(hex, 'light'))}`);
  console.log(`  ${hex} -> dark  ${JSON.stringify(brandTokens(hex, 'dark'))}`);
}
failures += brandFailures;

console.log(failures ? `\n${failures} pair(s) below the target` : '\nall pairs meet their target');
process.exit(failures ? 1 : 0);
