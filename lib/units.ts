/**
 * The words a loyalty programme counts in, by the rules of the web app
 * (web/lib/loyalty/units.ts): the restaurant's own names ("Seemeile",
 * "Seemeilen") or Stempel / Punkt / Punkte, the singular for one, and the
 * dative after "von" and "ab" ("von 10 Stempeln", "ab 100 Punkten").
 */
export interface ProgramUnits {
  mode: 'stamp' | 'points';
  unitNameSingular?: string | null;
  unitNamePlural?: string | null;
}

const DEFAULTS = {
  stamp: { singular: 'Stempel', plural: 'Stempel' },
  points: { singular: 'Punkt', plural: 'Punkte' },
} as const;

export function unitSingular(p: ProgramUnits): string {
  return p.unitNameSingular?.trim() || DEFAULTS[p.mode].singular;
}

export function unitPlural(p: ProgramUnits): string {
  return p.unitNamePlural?.trim() || DEFAULTS[p.mode].plural;
}

/** The word for `count`: "1 Punkt", "3 Punkte". */
export function unitLabel(p: ProgramUnits, count: number): string {
  return count === 1 ? unitSingular(p) : unitPlural(p);
}

/** "3 Stempel", "1 Seemeile", "42 Seemeilen". */
export function formatUnits(p: ProgramUnits, count: number): string {
  return `${count} ${unitLabel(p, count)}`;
}

/**
 * A German plural in the dative: "Punkten", "Stempeln"; a plural that ends
 * in -n or -s already ("Seemeilen", "Coins") stays.
 */
export function dativePlural(plural: string): string {
  return /[ns]$/i.test(plural) ? plural : `${plural}n`;
}

/** The word after "von" or "ab": "ab 1 Punkt", "von 10 Stempeln". */
export function unitLabelDative(p: ProgramUnits, count: number): string {
  return count === 1 ? unitSingular(p) : dativePlural(unitPlural(p));
}

/** "1 Punkt", "100 Punkten": the count with its word after "von" or "ab". */
export function formatUnitsDative(p: ProgramUnits, count: number): string {
  return `${count} ${unitLabelDative(p, count)}`;
}
