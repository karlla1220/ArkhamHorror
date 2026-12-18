import type { AttackFx } from '@/arkham/interpreter/logPlayback'
import { TENTACLE_END_MS, spellHitMotion } from '@/arkham/ux/components/fx/tentacles'

/* How many strikes an attack plays and when, the one place both frames read it: the
 * board cut-in (E, the enemy survives) and the head-to-head (A, the killing attack) or
 * the defeat scene. Each strike is one point of damage, up to MAX_STRIKES; a spell is one
 * big spell whatever the damage. The FX components draw a strike; this says how many and
 * how far apart. */
export const MAX_STRIKES = 5

/** A gun first aims (its reticle settles): its shots fire this long after its FX mounts
 * (PlaybackFx's --aim). */
export const GUN_AIM_MS = 250

/** When each of a gun's `strikes` shots fires, in ms after its FX mounts. */
export function shotTimesMs(strikes: number): number[] {
  const gap = strikeGapMs('firearm', strikes)
  return Array.from({ length: strikes }, (_, i) => GUN_AIM_MS + i * gap)
}

/** The strikes an attack of `damage` plays: one per point (capped), a spell one big one. */
export function strikesFor(fx: AttackFx, damage: number): number {
  const n = Math.max(0, Math.floor(damage))
  if (fx === 'spell') return n > 0 ? 1 : 0
  return Math.min(MAX_STRIKES, n)
}

/** Time between two strikes' starts (a gun's shots share ~400 ms, 180 ms apart at most). */
export function strikeGapMs(fx: AttackFx, strikes: number): number {
  switch (fx) {
    case 'firearm':
      return Math.min(180, 400 / Math.max(1, strikes))
    case 'blade':
      return 240
    case 'blunt':
      return 260
    case 'spell':
      return 0
    default: {
      const never: never = fx
      throw new Error(`unhandled attack fx ${never}`)
    }
  }
}

// One strike, from its start until it has settled (a gun first aims, 250 ms).
const STRIKE_MS: Readonly<Record<AttackFx, number>> = { firearm: 550, blade: 600, blunt: 540, spell: 900 }

/** From the first strike's start to the last one settled; 0 for no strike. */
export function strikeSpanMs(fx: AttackFx, strikes: number): number {
  if (strikes <= 0) return 0
  return STRIKE_MS[fx] + (strikes - 1) * strikeGapMs(fx, strikes)
}

/** How much longer than its strikes' span the board holds a spell's hit: its tentacles (fx/tentacles)
 * lash once at 1 damage and grip at 2+, longer than the 0.9 s the hold was set for. */
export function spellHoldExtraMs(damage: number): number {
  return TENTACLE_END_MS[spellHitMotion(damage)] - STRIKE_MS.spell
}

export interface EnemyDefeatTiming {
  /** Strikes before the finisher: N-1 of the killing damage, a spell its one big spell. */
  preShots: number
  /** When the strikes start (ms from the scene's start). */
  strikeAtMs: number
  /** When the finisher starts on EnemyDefeatArt (ms from the scene's start). */
  finisherAtMs: number
  /** How long the scene holds before it fades (ms). */
  sceneMs: number
}

/* The defeat of an enemy: its killing damage's strikes but the last, then the finisher (the
 * last strike, which never comes back). A spell's finisher is its whole kill: the tentacles
 * creep in, grip and crush the picture (fx/FinisherSpellFx), no strike before it. The
 * head-to-head (A) starts its strikes later than the defeat scene, once the two sides have
 * come in. Effect defeats (no damage) play the finisher alone. */
export function enemyDefeatTiming(damage: number, cause: AttackFx, frame: 'scene' | 'faceoff'): EnemyDefeatTiming {
  const n = Math.max(0, Math.floor(damage))
  const preShots = cause === 'spell' ? 0 : Math.max(0, Math.min(MAX_STRIKES, n) - 1)
  const strikeAtMs = frame === 'faceoff' ? 480 : 160
  const finisherAtMs = strikeAtMs + strikeSpanMs(cause, preShots)
  // The face-off holds for the blade's halves to part, hang and fall (FinisherBladeFx); a spell's
  // for its tentacles to crush the picture and sink (fx/tentacles' gripKill).
  const sceneMs = finisherAtMs + (cause === 'spell' ? TENTACLE_END_MS.gripKill : frame === 'faceoff' ? 1800 : 1440)
  return { preShots, strikeAtMs, finisherAtMs, sceneMs }
}
