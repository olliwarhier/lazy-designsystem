---
'@lazy-designsystem/engine': minor
---

Tint-Generator nach Spezifikation 02 (3. Fassung): Stufen nach Kontrast-Zonen (Grenzen nach Priorität APCA 75 → 90 → 60, WCAG 7 → 13 → 10 → 5, Füllstufen reihum und gleichmäßig in L, Grenzen nie unter ihrem Niveau, `scale.ok` statt stillem Verschieben). Lightness-Modus (`basis`, `distribution`, `lightnessScale`) entfernt. Neu: `generatePalettes` mit „Paletten-Chroma annähern" pro Kategorie (`ThemeConfig.approach`), neue Ranges (Referenzen 95–100 / 10–25, Außenpunkte 95–100 / 10–20) und Chroma-Standards (Neutral 0,025 / 0,01, Color 0,18 / 0,025).
