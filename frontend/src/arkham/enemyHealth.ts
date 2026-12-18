/* An enemy's health as every surface shows it: the map's health bar, the engaged token, the HUD
 * tile and the focus screens' stat lines all read it here, so they never disagree.
 *
 * From the game state only (reproducible):
 *   max      the health the engine will use (modifiedHealth); null when the card has none (a dash)
 *   dealt    damage tokens on the enemy
 *   pending  damage dealt to it but not yet placed (assignedDamage: the engine holds it until the
 *            damage is assigned, then it becomes tokens). The bar blinks those cells.
 *   left     what it has now: max - dealt. The pending cells are the last ones of these. */
export interface EnemyHealthReading {
  max: number | null
  dealt: number
  pending: number
  left: number | null
}

export function enemyHealthReading(enemy: {
  modifiedHealth: number | null
  tokens?: Partial<Record<string, number>> | null
  assignedDamage?: number | null
}): EnemyHealthReading {
  const max = enemy.modifiedHealth ?? null
  const dealt = enemy.tokens?.Damage ?? 0
  const pending = Math.max(0, enemy.assignedDamage ?? 0)
  return { max, dealt, pending, left: max === null ? null : Math.max(0, max - dealt) }
}

/* The health the map shows while damage rows on the enemy wait to be played (재생): the `held`
 * damage they deal is taken back off, so it drops as their blows land (useBoardHighlight's heldOf).
 * Off the tokens, not the health left: an enemy that is not defeated can hold more damage than its
 * health, and the rows' damage added to a health left of 0 would show it with more than it had.
 * Pending damage (dealt, not placed) goes back first: a delayed hit's row tells it. */
export function withHeld(r: EnemyHealthReading, held: number): EnemyHealthReading {
  if (held <= 0) return r
  const pending = Math.max(0, r.pending - held)
  const dealt = Math.max(0, r.dealt - Math.max(0, held - r.pending))
  return { max: r.max, dealt, pending, left: r.max === null ? null : Math.max(0, r.max - dealt) }
}

/* The bar's length is shared by all enemies: a full card width is REFERENCE_HEALTH, so 1, 2 and 3
 * health read as a quarter, a half and three quarters of it (the user's pick: low health must tell
 * apart at a glance). From REFERENCE_HEALTH up it fills the width and its cells get thinner, and past
 * MAX_CELLS it stops being cells (a barcode) and becomes one bar with a tick every TICK_EVERY. */
export const REFERENCE_HEALTH = 4
export const MAX_CELLS = 8
export const TICK_EVERY = 5

export type HealthCell = 'full' | 'pending' | 'empty'

export interface HealthBarLayout {
  /** Share of the full bar width this enemy's bar takes (0..1]. */
  length: number
  /** One entry per health, left to right; null when the bar is continuous. */
  cells: HealthCell[] | null
  /** Continuous bar: the shares of it that are full and pending (pending sits right after full). */
  fullShare: number
  pendingShare: number
  /** The number at the bar's end: health left. */
  label: number
}

/** null: nothing to draw (no health value and no damage on it). */
export function healthBarLayout(r: EnemyHealthReading): HealthBarLayout | null {
  if (r.max === null || r.left === null || r.max <= 0) return null
  const pending = Math.min(r.pending, r.left)
  const solid = r.left - pending
  const length = Math.min(r.max, REFERENCE_HEALTH) / REFERENCE_HEALTH
  const cells: HealthCell[] | null = r.max <= MAX_CELLS
    ? Array.from({ length: r.max }, (_, i) => (i < solid ? 'full' : i < r.left! ? 'pending' : 'empty'))
    : null
  return { length, cells, fullShare: solid / r.max, pendingShare: pending / r.max, label: r.left }
}
