/* Teutonic's figures have their own ink heights (3 5 7 9 hang below the baseline, 0 is short):
 * [bottom, top] in font units of 1000, read from assets/fonts/teutonic.woff2. A number drawn in a
 * disc is centred on its own ink, so a 3 and a 0 side by side sit level. The CSS adds
 * (var(--ink-mid, 313) - 313) * 0.001em to its 0.063em lift, which centres the full-height figures
 * (0 1 2 4 6 8, ink middle averaging 313) in a line-height 1 box: hhea 750/-250 puts the baseline
 * 0.75em down, so their ink middle sits 0.063em above the box middle (also measured in Chromium). */
const FIGURE_INK: Record<string, [number, number]> = {
  0: [-19, 613], 1: [6, 650], 2: [-11, 648], 3: [-114, 656], 4: [9, 642],
  5: [-107, 650], 6: [-12, 620], 7: [-154, 646], 8: [-12, 620], 9: [-131, 621],
}

/** The style that centres `value` on its ink; none when it has no figures (a dash, an X). */
export function figureInk(value: number | string | null | undefined) {
  const ink = [...String(value ?? '')].flatMap((c) => FIGURE_INK[c] ? [FIGURE_INK[c]] : [])
  if (ink.length === 0) return undefined
  return { '--ink-mid': (Math.min(...ink.map((i) => i[0])) + Math.max(...ink.map((i) => i[1]))) / 2 }
}
