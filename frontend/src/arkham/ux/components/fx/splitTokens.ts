import { imgsrc } from '@/arkham/helpers'

/* Numberless physical tokens splitting rapidly near the struck card's centre (capped at 5):
 * what a hit leaves, after its last strike. */
export interface SplitToken {
  key: string
  kind: 'damage' | 'horror'
  src: string
  style: Record<string, string>
}

const MAX_SPLIT = 5
const SPLIT_DELAYS = [185, 247, 293, 371, 423]
const SPLIT_DURS = [220, 248, 215, 255, 232]
// [tx(cqw), ty(cqw), rot(deg)] per count (1..5): organic scatter legible on 44px..168px cards.
const SCATTER: Readonly<Record<number, readonly (readonly [number, number, number])[]>> = {
  1: [[-2, 2, -8]],
  2: [[-18, -8, -15], [19, 10, 13]],
  3: [[-21, -13, -17], [22, -4, 14], [-3, 18, -6]],
  4: [[-22, -16, -16], [19, -12, 13], [-16, 17, -9], [22, 14, 16]],
  5: [[-23, -17, -18], [21, -15, 14], [0, 0, -5], [-20, 18, -11], [22, 16, 15]],
}

const damageTokenImg = imgsrc('tokens/damage-token.png')
const horrorTokenImg = imgsrc('tokens/horror-token.png')

/** `count` tokens of one kind; `dual` when damage and horror land together (two clusters);
 * `delayShift` ms later than a single strike's (after a strike train). */
export function makeSplits(kind: 'damage' | 'horror', count: number, dual: boolean, delayShift: number): SplitToken[] {
  const n = Math.min(MAX_SPLIT, Math.max(0, count))
  if (n === 0) return []
  const pts = SCATTER[n]
  const ox = dual ? (kind === 'damage' ? '40%' : '61%') : '50%'
  const oy = dual ? (kind === 'damage' ? '42%' : '64%') : '53%'
  const spread = dual ? 0.72 : 1
  const sizeW = dual ? (n >= 3 ? '26cqw' : '29cqw') : (n >= 3 ? '31cqw' : '35cqw')
  const src = kind === 'damage' ? damageTokenImg : horrorTokenImg
  const glow = kind === 'damage' ? '#ff7058' : '#7a9dff'

  return pts.map(([x, y, rot], i) => ({
    key: `${kind}-${i}`,
    kind,
    src,
    style: {
      '--ox': ox,
      '--oy': oy,
      '--tx': `${(x * spread).toFixed(1)}cqw`,
      '--ty': `${(y * spread).toFixed(1)}cqw`,
      '--rot': `${rot}deg`,
      '--delay':
        kind === 'horror' && dual
          ? `calc(${SPLIT_DELAYS[i] + delayShift}ms + var(--horror-delay, 300ms))`
          : `${SPLIT_DELAYS[i] + delayShift}ms`,
      '--dur': `${SPLIT_DURS[i]}ms`,
      '--st-w': sizeW,
      '--glow': glow,
    },
  }))
}
