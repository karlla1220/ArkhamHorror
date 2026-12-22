/* The pure part of the skill test's playback (SkillTestDuel.vue): which tokens are
 * new, what a slot reel scrolls past before it stops, and the numbers a count walks
 * through. The playback only paces what the backend already holds -- the tokens in
 * the test and `skillTestResults` -- so a reload shows the same end state without it
 * (AGENTS.md, "Every behaviour is reproducible from backend state"). */
import { chaosTokenImageName, type TokenFace } from '@/arkham/types/ChaosToken'

/** How smeared a reel cell is: 'v' while the reel runs fast, 'vl' as it slows. */
export type MotionStrength = 'v' | 'vl'

// Baked by scripts/bake-chaos-token-motion.mjs, shipped with the app rather than
// the asset host so a new face never points at a missing file there.
const motionImages = import.meta.glob('/src/assets/chaos-token-motion/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

/** The motion-blurred face for a reel cell; null for a face with none baked (homebrew). */
export function motionTokenImage(face: TokenFace, strength: MotionStrength): string | null {
  const name = chaosTokenImageName(face)
  if (!name) return null
  return motionImages[`/src/assets/chaos-token-motion/ct-${name}-${strength}.webp`] ?? null
}

// Position in cells on the strip's animation clock. Ease out until the last
// tenth, then reserve that time for the little overshoot and return.
export const REEL_TRAVEL = 0.9
export function reelPosition(progress: number, passing: number): number {
  const u = Math.min(1, Math.max(0, progress / REEL_TRAVEL))
  return passing * (1 - (1 - u) ** 2)
}

export interface BagFace {
  face: TokenFace
  count: number
}

/** The bag as it stands, a count per face. */
export function bagFaces(tokens: readonly { face: TokenFace }[]): BagFace[] {
  const counts = new Map<TokenFace, number>()
  for (const { face } of tokens) counts.set(face, (counts.get(face) ?? 0) + 1)
  return [...counts].map(([face, count]) => ({ face, count }))
}

/** The faces a reel scrolls past and then stops on: `passing` cells drawn from the
 * bag in proportion to their counts, then `target`. No two neighbours share a face,
 * and the cell just before the target is not the target's face, so the stop reads as
 * a change. Decoration only: the target is the token the backend revealed. */
export function reelFaces(
  bag: readonly BagFace[],
  passing: number,
  target: TokenFace,
  random: () => number = Math.random,
): TokenFace[] {
  const pool = bag.flatMap((b) => Array.from({ length: Math.max(0, b.count) }, () => b.face))
  if (pool.length === 0) pool.push(target)
  const out: TokenFace[] = []
  let prev: TokenFace | null = null
  for (let i = 0; i < passing; i++) {
    const last = i === passing - 1
    const allowed = pool.filter((f) => f !== prev && !(last && f === target))
    // A bag of one or two faces cannot always avoid a repeat: show what it has.
    const candidates = allowed.length ? allowed : pool
    const pick = candidates[Math.floor(random() * candidates.length)]
    out.push(pick)
    prev = pick
  }
  out.push(target)
  return out
}

/** Token ids in `ids` not yet in `seen`, in order: the ones a reel should spin for. */
export function newlyRevealed(seen: ReadonlySet<string>, ids: readonly string[]): string[] {
  return ids.filter((id) => !seen.has(id))
}

/** The values a count walks through from `from` to `to`: every step after `from`,
 * ending on `to`. Empty when they are equal. */
export function countSteps(from: number, to: number): number[] {
  const dir = Math.sign(to - from)
  return Array.from({ length: Math.abs(to - from) }, (_, i) => from + dir * (i + 1))
}

/** What a skill test's numbers end on: the backend's three parts, never below 0. */
export function duelTotal(skill: number, icons: number, tokens: number): number {
  return Math.max(0, skill + icons + tokens)
}

/** "+1", "−2": a token's worth on the shot that carries it. */
export function signedValue(v: number): string {
  return v < 0 ? `−${-v}` : `+${v}`
}
