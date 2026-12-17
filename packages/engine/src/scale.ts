// Stufen-Skala nach Spezifikation 02 (3. Fassung, Kontrast-Zonen), Abschnitt 3–4.
// Alle Lightness-Werte auf der Skala 0–100.
import { apca, oklchToRgb, wcag } from '@lazy-designsystem/core';

export type ContrastSystem = 'apca' | 'wcag';

/** Farbe in OKLCH, Lightness 0–100 */
export interface Lch {
  l: number;
  c: number;
  h: number;
}

export interface ScaleSettings {
  /** Stepzahl gesamt, ungerade, 7–15 */
  steps: number;
  system: ContrastSystem;
  /** Referenzflächen, nur Messbezug (Spec 02, 4.1): hell 95–100, dunkel 10–25 */
  lightBg: Lch;
  darkBg: Lch;
  /** Oberer Außenpunkt, 95–100 */
  upper: number;
  /** Unterer Außenpunkt, 10–20 */
  lower: number;
}

export const DEFAULT_SCALE: ScaleSettings = {
  steps: 11,
  system: 'apca',
  lightBg: { l: 98, c: 0, h: 0 },
  darkBg: { l: 20, c: 0, h: 0 },
  upper: 100,
  lower: 10,
};

/** Erlaubte Bereiche der Eingaben */
export const SCALE_RANGES = {
  lightBg: [95, 100],
  darkBg: [10, 25],
  upper: [95, 100],
  lower: [10, 20],
} as const;

/** Mindestabstand: 3 L bei oberem Außenpunkt 100, sonst 2 L (Spec 02, 3) */
export const minGap = (upper: number) => (upper >= 100 ? 3 : 2);

/**
 * Kontrastgrenzen je System, nach Priorität (Spec 02, 4.2). Pro Seite werden die ersten n − 1 zugeschaltet.
 * APCA: Body 75, Caption 90, Large 60. WCAG: AAA 7, 13 (kräftige Stufe nahe L 90), Caption 10, AA als 5
 * (4,5 läge zu nah am Zentrum). 13 und 5 sind Setzungen für mehr Auswahl im Theme-Builder.
 */
export const CONTRAST_BOUNDS: Record<ContrastSystem, readonly number[]> = {
  apca: [75, 90, 60],
  wcag: [7, 13, 10, 5],
};

export type StepKind = 'bound' | 'fill' | 'outer';

export interface SideInfo {
  /** Stufen dieser Seite (ohne Zentrum), vom Zentrum nach außen, gerundet */
  values: number[];
  /** Art je Stufe: Kontrastgrenze, Füllstufe oder Außenpunkt */
  kinds: StepKind[];
  /** zugeschaltete Kontrastgrenzen, von innen nach außen */
  bounds: number[];
}

export interface Scale {
  system: ContrastSystem;
  /** alle Steps absteigend (hell → dunkel), gerundet. Das ist auch der Stufenname. */
  values: number[];
  center: number;
  centerIndex: number;
  minGap: number;
  /** false: mit diesen Einstellungen passen nicht alle Stufen mit Mindestabstand. values ist dann nur eine Näherung. */
  ok: boolean;
  light: SideInfo;
  dark: SideInfo;
  /** Kontrast je Stufe gegen den Messbezug: hell gegen dunklen Hintergrund, dunkel gegen hellen, Zentrum gegen dunklen */
  contrasts: number[];
  /** Messbezug als RGB */
  lightBg: { r: number; g: number; b: number };
  darkBg: { r: number; g: number; b: number };
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const grey = (l: number) => oklchToRgb({ l: l / 100, c: 0, h: 0 });
const toRgb = (c: Lch) => oklchToRgb({ l: c.l / 100, c: c.c, h: c.h });
type Rgb = ReturnType<typeof grey>;
const measure = (system: ContrastSystem, fg: Rgb, bg: Rgb) => (system === 'apca' ? Math.abs(apca(fg, bg)) : wcag(fg, bg));

/** Bisektion: x in [lo, hi] mit f(x) = 0, f monoton */
export function solve(f: (x: number) => number, lo: number, hi: number, steps = 50): number {
  const up = f(hi) > f(lo);
  for (let i = 0; i < steps; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0 === up) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

interface Point {
  l: number;
  kind: StepKind;
}

/**
 * Eine Seite nach der Kontrast-Zonen-Regel (Spec 02, 4.2):
 * Grenzen nach Priorität, Zonen von innen nach außen, freie Plätze reihum (äußerste Zone zuerst),
 * in der Zone gleichmäßig in L. Grenzen runden zur kontraststärkeren Seite.
 */
function contrastSide(system: ContrastSystem, center: number, outer: number, n: number, bg: Rgb, gap: number): SideInfo & { fits: boolean } {
  const f = (l: number) => measure(system, grey(l), bg);
  const cv = f(center);
  const ov = f(outer);
  const dir = Math.sign(outer - center) || 1;
  const lo = Math.min(center, outer);
  const hi = Math.max(center, outer);

  const bounds = CONTRAST_BOUNDS[system]
    .slice(0, Math.max(0, n - 1))
    .filter((v) => v > cv && v < ov)
    .sort((a, b) => a - b);
  while (bounds.length + 1 > n) bounds.shift();
  const boundL = bounds.map((v) => solve((l) => f(l) - v, lo, hi));

  // Zonen innen → außen; ohne Grenze eine Zone vom Zentrum zum Außenpunkt
  const zones: [number, number][] = boundL.length ? boundL.map((a, i) => [a, boundL[i + 1] ?? outer]) : [[center, outer]];
  const fill = zones.map(() => 0);
  const capacity = zones.map(([a, b]) => Math.floor(Math.abs(b - a) / gap) - 1);
  let free = n - bounds.length - 1;
  // reihum, äußerste Zone zuerst; Zonen ohne Platz werden übersprungen
  const distribute = (limit: boolean) => {
    while (free > 0) {
      let placed = false;
      for (let z = zones.length - 1; z >= 0 && free > 0; z--) {
        if (limit && fill[z] >= capacity[z]) continue;
        fill[z]++;
        free--;
        placed = true;
      }
      if (!placed) return;
    }
  };
  distribute(true);
  const fits = free === 0;
  // Näherung, wenn die Zonen voll sind: trotzdem alle Stufen erzeugen (ok = false)
  distribute(false);

  const pts: Point[] = [...boundL.map((l) => ({ l, kind: 'bound' as const })), { l: outer, kind: 'outer' }];
  zones.forEach(([a, b], z) => {
    for (let k = 1; k <= fill[z]; k++) pts.push({ l: a + ((b - a) * k) / (fill[z] + 1), kind: 'fill' });
  });
  pts.sort((x, y) => Math.abs(x.l - center) - Math.abs(y.l - center));
  // Grenzen nie unter ihr Kontrastniveau runden
  const outward = dir > 0 ? Math.ceil : Math.floor;
  const values = pts.map((p) => (p.kind === 'bound' ? outward(p.l - dir * 1e-6) : Math.round(p.l)));
  return { values, kinds: pts.map((p) => p.kind), bounds, fits };
}

const normLch = (c: Partial<Lch> | undefined, fallback: Lch, lo: number, hi: number): Lch => ({
  l: clamp(Number(c?.l ?? fallback.l), lo, hi),
  c: clamp(Number(c?.c ?? fallback.c), 0, 0.1),
  h: ((Number(c?.h ?? fallback.h) % 360) + 360) % 360,
});

export function normalizeScale(s: Partial<ScaleSettings>): ScaleSettings {
  const m = { ...DEFAULT_SCALE, ...s };
  let steps = clamp(Math.round(m.steps), 7, 15);
  if (steps % 2 === 0) steps += 1;
  const R = SCALE_RANGES;
  return {
    steps: Math.min(steps, 15),
    system: m.system === 'wcag' ? 'wcag' : 'apca',
    lightBg: normLch(m.lightBg, DEFAULT_SCALE.lightBg, R.lightBg[0], R.lightBg[1]),
    darkBg: normLch(m.darkBg, DEFAULT_SCALE.darkBg, R.darkBg[0], R.darkBg[1]),
    upper: clamp(Math.round(m.upper), R.upper[0], R.upper[1]),
    lower: clamp(Math.round(m.lower), R.lower[0], R.lower[1]),
  };
}

/** Zentrum: gleicher (= niedrigster gemeinsamer) Kontrast zu beiden Referenzflächen */
export function contrastCenter(system: ContrastSystem, lightBg: Rgb, darkBg: Rgb, lo = 25, hi = 95): number {
  return solve((l) => measure(system, grey(l), darkBg) - measure(system, grey(l), lightBg), lo, hi);
}

/** Skala nach der Kontrast-Zonen-Regel (Spec 02, 4) */
export function buildScale(settings: Partial<ScaleSettings> = {}): Scale {
  const s = normalizeScale(settings);
  const n = (s.steps - 1) / 2;
  const gap = minGap(s.upper);
  const lightBg = toRgb(s.lightBg);
  const darkBg = toRgb(s.darkBg);
  const exact = contrastCenter(s.system, lightBg, darkBg, s.darkBg.l + 1, s.lightBg.l - 1);
  const center = Math.round(exact);
  const light = contrastSide(s.system, exact, s.upper, n, darkBg, gap);
  const dark = contrastSide(s.system, exact, s.lower, n, lightBg, gap);
  const values = [...[...light.values].reverse(), center, ...dark.values];
  let ok = light.fits && dark.fits;
  for (let i = 1; i < values.length; i++) if (values[i - 1] - values[i] < gap) ok = false;
  const contrasts = values.map((l) => measure(s.system, grey(l), l >= center ? darkBg : lightBg));
  const side = ({ values, kinds, bounds }: SideInfo): SideInfo => ({ values, kinds, bounds });
  return { system: s.system, values, center, centerIndex: n, minGap: gap, ok, light: side(light), dark: side(dark), contrasts, lightBg, darkBg };
}
