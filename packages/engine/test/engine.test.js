import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScale, generatePalette, generatePalettes, resolvePalette, chromaAt, buildTheme, toCss, contrast, meetsMin, PRESETS, CONTRAST_BOUNDS } from '../dist/index.js';

const std = (s) => buildScale(s).values.join(' ');
const refs = (l, d, upper, lower) => ({ lightBg: { l, c: 0, h: 0 }, darkBg: { l: d, c: 0, h: 0 }, upper, lower });

test('Kontrast-Zonen: Standard APCA (Referenzen 98 / 20, Range 100 / 10)', () => {
  assert.equal(std({ steps: 7 }), '100 93 85 70 50 37 10');
  assert.equal(std({ steps: 9 }), '100 93 85 77 70 62 50 37 10');
  assert.equal(std({ steps: 11 }), '100 96 93 85 77 70 62 50 37 24 10');
  assert.equal(std({ steps: 13 }), '100 96 93 88 85 77 70 62 50 44 37 24 10');
  assert.equal(std({ steps: 15 }), '100 96 93 88 85 81 77 70 62 56 50 44 37 24 10');
  assert.deepEqual(buildScale({ steps: 11 }).contrasts.map(Math.round), [107, 98, 92, 76, 61, 49, 60, 76, 90, 99, 102]);
});

test('Kontrast-Zonen: Standard WCAG', () => {
  const w = (steps) => std({ steps, system: 'wcag' });
  assert.equal(w(7), '100 89 71 57 45 29 10');
  assert.equal(w(9), '100 89 81 71 57 45 36 29 10');
  assert.equal(w(11), '100 89 81 71 63 57 52 45 36 29 10');
  assert.equal(w(13), '100 94 89 81 71 63 57 52 45 36 29 20 10');
  assert.equal(w(15), '100 94 89 85 81 71 63 57 52 45 36 33 29 20 10');
});

test('Kontrast-Zonen: Grenzfälle (Referenzen und Range)', () => {
  assert.equal(std({ steps: 11, ...refs(95, 20, 95, 15) }), '95 93 88 85 77 68 57 45 30 23 15');
  assert.equal(std({ steps: 15, ...refs(95, 20, 95, 15) }), '95 93 90 87 85 81 77 68 57 52 45 38 30 23 15');
  assert.equal(std({ steps: 11, system: 'wcag', ...refs(95, 20, 95, 15) }), '95 89 81 71 63 56 50 43 34 27 15');
  assert.equal(std({ steps: 11, ...refs(100, 25, 100, 20) }), '100 96 93 86 78 71 64 53 41 31 20');
  assert.equal(std({ steps: 15, system: 'wcag', ...refs(100, 25, 100, 20) }), '100 96 93 89 85 75 66 60 54 46 38 35 31 26 20');
});

test('Kontrast-Zonen: Eigenschaften über alle erlaubten Einstellungen', () => {
  let fails = 0;
  for (const system of ['apca', 'wcag'])
    for (const steps of [7, 9, 11, 13, 15])
      for (const l of [95, 98, 100])
        for (const d of [10, 15, 20, 25])
          for (const upper of [95, 100])
            for (const lower of [10, 15, 20]) {
              const sc = buildScale({ system, steps, ...refs(l, d, upper, lower) });
              const v = sc.values;
              assert.equal(v.length, steps);
              assert.equal(v[0], upper);
              assert.equal(v.at(-1), lower);
              assert.equal(sc.minGap, upper === 100 ? 3 : 2);
              if (!sc.ok) {
                fails++;
                continue;
              }
              for (let i = 1; i < v.length; i++) assert.ok(v[i - 1] - v[i] >= sc.minGap, `${system} ${v}`);
              // jede Grenze erreicht ihr Kontrastniveau
              for (const [side, sign] of [[sc.light, -1], [sc.dark, 1]])
                side.kinds.forEach((k, i) => {
                  if (k !== 'bound') return;
                  const idx = sc.centerIndex + sign * (i + 1);
                  const b = side.bounds[side.kinds.slice(0, i).filter((x) => x === 'bound').length];
                  assert.ok(sc.contrasts[idx] >= b - 1e-6, `${system} ${steps} Grenze ${b}: ${sc.contrasts[idx]}`);
                });
            }
  // nur WCAG ab 11 Stufen mit Referenzen 100 / 10 passt nicht
  assert.equal(fails, 9);
});

test('Kontrast-Zonen: Grenzen nach Priorität', () => {
  assert.deepEqual(CONTRAST_BOUNDS.apca, [75, 90, 60]);
  assert.deepEqual(CONTRAST_BOUNDS.wcag, [7, 13, 10, 5]);
  assert.deepEqual(buildScale({ steps: 7 }).light.bounds, [75, 90]);
  assert.deepEqual(buildScale({ steps: 9 }).dark.bounds, [60, 75, 90]);
});

const blue = { id: 'b', name: 'blue', type: 'color', hue: 253, chromaMax: 0.2, chromaMin: 0.05 };

test('Chroma: Kurve über Lightness, Minimum hell voll und dunkel halb', () => {
  const sc = buildScale({ steps: 11 });
  assert.equal(chromaAt(sc.center, sc, blue), 0.2);
  assert.ok(Math.abs(chromaAt(100, sc, blue) - 0.05) < 1e-9);
  assert.ok(Math.abs(chromaAt(10, sc, blue) - 0.125) < 1e-9);
});

test('Palette: Namen nach Stufe, Weiß ohne Chroma, Außenpunkt unter 100 mit Chroma', () => {
  const p = generatePalette(blue, { steps: 11 });
  assert.equal(p[0].name, 'blue-100');
  assert.equal(p[0].hex, '#ffffff');
  assert.ok(p.find((t) => t.l === 70).isCenter);
  const q = generatePalette(blue, { steps: 11, upper: 97 });
  assert.ok(q[0].c > 0.04);
});

test('Annähern: nur innerhalb der Kategorie, Neutral nie', () => {
  const sc = buildScale({ steps: 11 });
  const cat = (id, type, hue, category) => ({ id, name: id, type, category, hue, chromaMax: 0.18, chromaMin: 0.025 });
  const ps = [cat('n', 'neutral', 250, 'neutral'), cat('b', 'color', 250, 'color'), cat('y', 'color', 90, 'color'), cat('a', 'color', 330, 'accent')];
  const off = generatePalettes(ps, sc, 0);
  const full = generatePalettes(ps, sc, 1);
  const half = generatePalettes(ps, sc, 0.5);
  const i = sc.values.indexOf(93);
  // 100 %: Blau und Gelb gleich, Neutral unverändert, eigene Kategorie nur unter sich
  assert.ok(Math.abs(full.b[i].c - full.y[i].c) < 1e-9);
  assert.equal(full.n[i].c, off.n[i].c);
  assert.ok(full.a[i].c >= full.b[i].c - 1e-9);
  // 50 % liegt dazwischen
  assert.ok(half.b[i].c <= off.b[i].c + 1e-9 && half.b[i].c >= full.b[i].c - 1e-9);
});

test('Kontrast: jede Palette hat je Stufe denselben Kontrast wie Neutral', () => {
  const sc = buildScale({ steps: 11 });
  for (const hue of [30, 90, 150, 250]) {
    const p = generatePalette(resolvePalette({ id: 'x', name: 'x', type: 'color', hue, chromaMax: 0, chromaMin: 0 }), sc);
    p.forEach((t, i) => {
      const bg = t.l >= sc.center ? sc.darkBg : sc.lightBg;
      assert.ok(Math.abs(contrast(t.rgb, bg, 'apca') - sc.contrasts[i]) < 0.5, `H ${hue} ${t.name}: ${contrast(t.rgb, bg, 'apca')} statt ${sc.contrasts[i]}`);
    });
  }
});

test('Gemeinsames Chroma: Kategorie gilt, außer bei eigenem Chroma', () => {
  const cats = [{ id: 'color', name: 'Color', type: 'color', chromaMax: 0.16, chromaMin: 0.05 }];
  const p = { id: 'x', name: 'x', type: 'color', category: 'color', hue: 250, chromaMax: 0.2, chromaMin: 0.1 };
  assert.equal(resolvePalette(p, cats, true).chromaMax, 0.16);
  assert.equal(resolvePalette({ ...p, ownChroma: true }, cats, true).chromaMax, 0.2);
  assert.equal(resolvePalette(p, cats, false).chromaMax, 0.2);
});

const palettes = [
  { id: 'n', name: 'slate', type: 'neutral', hue: 250, chromaMax: 0.02, chromaMin: 0 },
  { id: 'v', name: 'violet', type: 'color', hue: 295, chromaMax: 0.16, chromaMin: 0.05 },
  blue,
  { id: 'r', name: 'red', type: 'color', hue: 30, chromaMax: 0.16, chromaMin: 0.05 },
  { id: 'a', name: 'yellow', type: 'color', hue: 90, chromaMax: 0.16, chromaMin: 0.05 },
  { id: 'g', name: 'green', type: 'color', hue: 150, chromaMax: 0.16, chromaMin: 0.05 },
];
const groups = { neutral: 'n', brand: 'v', action: 'b', error: 'r', warning: 'a', success: 'g', information: 'b' };
const config = (extra = {}) => ({ scale: { steps: 11 }, palettes, groups, ...extra, options: { onBasePreset: 'large', ...extra.options } });

test('Theme: Basic-Flächen Light 100 · 96 · 93, Inverted 10 · 24 · 37 (Kontrast-Zonen)', () => {
  const { light } = buildTheme(config()).modes;
  const l = (id) => light.byId[id].l;
  assert.deepEqual([l('surface/default/subtle'), l('surface/default/base'), l('surface/default/bold')], [100, 96, 93]);
  assert.deepEqual([l('surface/inverted/subtle'), l('surface/inverted/base'), l('surface/inverted/bold')], [10, 24, 37]);
});

test('Theme: jeder gültige Slot erfüllt sein Preset, das Zentrum wird nie gewählt', () => {
  const theme = buildTheme(config());
  for (const mode of Object.values(theme.modes)) {
    for (const t of mode.tokens) {
      if (t.kind !== 'tint' || !t.candidates || t.status === 'error') continue;
      assert.notEqual(t.l, theme.scale.center, `${mode.mode} ${t.path}`);
      if (t.contrast?.min) assert.ok(meetsMin(t.contrast.apca, t.contrast.min, 'apca'), `${mode.mode} ${t.path}`);
    }
  }
});

test('Theme: Kontrast-Leiter – Subtle nie stärker als Base', () => {
  const theme = buildTheme(config());
  for (const mode of Object.values(theme.modes)) {
    const c = (id) => mode.byId[id].contrast.apca;
    assert.ok(c('on-surface/default/subtle') <= c('on-surface/default/base') + 0.05);
    assert.ok(c('on-surface/default/subtler') <= c('on-surface/default/subtle') + 0.05);
    assert.ok(c('action/default/subtle') <= c('action/default/base') + 0.05);
  }
});

test('Dark Mode: gespiegelt nach Kontrast, Action/Bold wird hell', () => {
  const { light, dark } = buildTheme(config()).modes;
  assert.ok(light.byId['action/default/bold'].l < 70);
  assert.ok(dark.byId['action/default/bold'].l > 70);
  const diff = Math.abs(dark.byId['action/default/bold'].contrast.apca - light.byId['action/default/bold'].contrast.apca);
  assert.ok(diff < 10, `Abweichung ${diff}`);
});

test('High Contrast: On-Surface/Subtle bekommt mehr Kontrast, Outlines deckend', () => {
  const { light, 'light-hc': hc } = buildTheme(config()).modes;
  assert.ok(hc.byId['on-surface/default/subtle'].contrast.apca > light.byId['on-surface/default/subtle'].contrast.apca);
  assert.equal(hc.byId['outline/default/subtle'].alpha, 1);
  assert.ok(light.byId['outline/default/subtle'].alpha < 1);
});

test('Override: ungültiger Tint wird auf den nächsten gültigen gesetzt', () => {
  const { light } = buildTheme(config({ overrides: { light: { 'action/default/bold': 80 } } })).modes;
  const t = light.byId['action/default/bold'];
  assert.equal(t.status, 'adjusted');
  assert.ok(meetsMin(t.contrast.apca, 'body', 'apca'));
});

test('Feedback synchron: Error, Success und Information teilen die Tints', () => {
  const { light } = buildTheme(config()).modes;
  for (const e of ['base', 'subtle']) {
    assert.equal(light.byId[`success/default/${e}`].l, light.byId[`error/default/${e}`].l);
    assert.equal(light.byId[`information/default/${e}`].l, light.byId[`error/default/${e}`].l);
  }
});

test('Hover/Pressed: Richtung nach Grenze, Prüfung gegen die On-Farbe', () => {
  const { light } = buildTheme(config()).modes;
  const bold = light.byId['action/default/bold'];
  assert.equal(light.byId['action/default/bold-hovered'].l, bold.l - 8);
  assert.equal(light.byId['action/default/bold-pressed'].l, bold.l - 16);
  assert.ok(light.byId['action/default/bold-pressed'].contrast);
});

test('Palettenregeln: Error-Palette exklusiv, Hue-Abstand zu Brand/Action', () => {
  const t = buildTheme(config({ groups: { ...groups, brand: 'r' } }));
  assert.ok(t.warnings.some((w) => w.includes('Error-Palette')));
});

test('Kontrast: WCAG-Werte wie erwartet', () => {
  const w = { r: 1, g: 1, b: 1 };
  const k = { r: 0, g: 0, b: 0 };
  assert.equal(Math.round(contrast(w, k, 'wcag')), 21);
  assert.equal(PRESETS.body.wcag, 7);
});

test('CSS-Export: data-scheme, data-contrast und Media Queries', () => {
  const css = toCss(buildTheme(config()));
  assert.match(css, /\[data-scheme="dark"\]/);
  assert.match(css, /\[data-contrast="more"\]/);
  assert.match(css, /prefers-color-scheme: dark/);
  assert.match(css, /--color-action-default-bold: #/);
  // Signal nicht aktiv → Fallback auf Action
  assert.match(css, /--color-signal-default-base: var\(--color-action-default-base\)/);
});
