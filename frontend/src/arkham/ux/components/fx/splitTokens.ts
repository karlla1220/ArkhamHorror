import { imgsrc } from '@/arkham/helpers'
import { seeded } from '@/arkham/ux/components/fx/bladeCuts'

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
  const src = imgsrc(kind === 'damage' ? 'tokens/damage-token.png' : 'tokens/horror-token.png')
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

const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)

/* Where the k-th token of a kind an assignment has put on a card lies (cqw from its centre, deg); it stays there until it is done
 * (DamageSoakModal). makeSplits' size and burst, but each at a seeded place of its own rather than
 * a place per count, so one more moves none already down. Seeded by what state holds (the card, what
 * it `held` before), so an undo or a reload puts it back. They may overlap but hide none: two of a
 * kind keep apart, damage leans up and left, horror down and right. */
export function pileSpot(card: string, held: number, kind: 'damage' | 'horror', k: number) {
  const next = seeded((hash(card + kind) + Math.imul(held + 1, 2654435761)) >>> 0)
  const down: [number, number][] = []
  let rot = 0
  while (down.length <= k) {
    let at: [number, number] = [0, 0]
    for (let tries = 0; tries < 6; tries++) {
      const angle = next() * Math.PI * 2
      const r = (down.length === 0 ? 8 : 21) * Math.sqrt(next())
      at = [Math.cos(angle) * r, Math.sin(angle) * r]
      if (down.every(([x, y]) => Math.hypot(x - at[0], y - at[1]) > 12)) break
    }
    down.push(at)
    rot = (next() - 0.5) * 40
  }
  const lean = kind === 'damage' ? -1 : 1
  return { x: down[k][0] + lean * 10, y: down[k][1] + lean * 11, rot }
}

/** That token as SplitTokens draws it: bursting from the centre as it lands, else where it lies. */
export function pileToken(card: string, held: number, kind: 'damage' | 'horror', k: number, landing: boolean): SplitToken {
  const { x, y, rot } = pileSpot(card, held, kind, k)
  return {
    key: `${kind}-${k}`,
    kind,
    src: imgsrc(kind === 'damage' ? 'tokens/damage-token.png' : 'tokens/horror-token.png'),
    style: {
      '--tx': `${x.toFixed(1)}cqw`,
      '--ty': `${y.toFixed(1)}cqw`,
      '--rot': `${rot.toFixed(1)}deg`,
      ...(landing ? {} : { '--delay': '0ms', '--dur': '0ms' }),
      '--st-w': '35cqw',
      '--glow': kind === 'damage' ? '#ff7058' : '#7a9dff',
    },
  }
}
