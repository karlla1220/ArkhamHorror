import { inject, provide, readonly, ref, type InjectionKey, type Ref } from 'vue'
import type { ActionCategory } from '@/arkham/interpreter'
import type { AttackFx, HitFx, LogBoardEffect } from '@/arkham/interpreter/logPlayback'
import { damageLandsMs } from '@/arkham/ux/components/fx/fxTiming'

export interface BoardAttack {
  fx: AttackFx
  amount: number
  /** The played row's seq: what seeds a blade's cuts (bladeCuts), the same on every seat. */
  seq: number
}

export interface BoardHit {
  fx: HitFx
  damage: number
  horror: number
  // false: the kinds only (an attack before its assignment); the tokens come with the assignment.
  tokens: boolean
}

export interface BoardHighlightStore {
  hoveredIds: Readonly<Ref<ReadonlySet<string>>>
  focusedTargetIds: Readonly<Ref<ReadonlySet<string>>>
  activeCategory: Readonly<Ref<ActionCategory | null>>
  setHoverIds: (ids: Iterable<string>) => void
  clearHover: () => void
  setFocusedTargets: (category: ActionCategory | null, ids: Iterable<string>) => void
  /** The numbers the target bar's rows and their cards on the map share (null: no list, none). */
  setTargetNumbers: (ids: readonly string[] | null) => void
  targetNumber: (id: string | null | undefined) => number | null
  clearFocusedTargets: () => void
  isHovered: (id: string | null | undefined) => boolean
  isFocusedTarget: (id: string | null | undefined) => boolean
  isHighlighted: (...ids: (string | null | undefined)[]) => boolean
  setPlaying: (play: BoardPlay) => void
  /** One more enemy hit, on top of what plays: a volley's hits overlap (ActionAnnouncer). */
  addPlayingAttack: (id: string, attack: BoardAttack) => void
  clearPlaying: () => void
  isPlayingThreat: (...ids: (string | null | undefined)[]) => boolean
  isPlayingPrimary: (...ids: (string | null | undefined)[]) => boolean
  /** The damage of an enemy attack row on this place (0 if none): used by health bars/rings. */
  shotOf: (...ids: (string | null | undefined)[]) => number
  /** The enemy attack FX and damage on this place (null if none): used by PlaybackFx. */
  attackOf: (...ids: (string | null | undefined)[]) => BoardAttack | null
  /** The ally/investigator hit FX (damage/horror) on this place (null if none). */
  hitOf: (...ids: (string | null | undefined)[]) => BoardHit | null
  /** A queued row's damage on an enemy, kept off its health until its strikes land (heldOf). */
  holdDamage: (hit: HeldHit) => void
  /** Drop what no row still queued (or playing) holds: an undone row, the end of a playback. */
  pruneHeld: (live: ReadonlySet<number>) => void
  /** The damage on this place still to land: the map shows its health without it (withHeld). */
  heldOf: (...ids: (string | null | undefined)[]) => number
}

/** One queued damage row on an enemy: the place it hits (as attackOf will know it), its row. */
export interface HeldHit {
  id: string
  seq: number
  fx: AttackFx
  amount: number
}

/** What a played row does on the board: its places, its effect, the place it is about
 * (logPrimaryId) and, for damage/horror, how much (logDamageAmount, logHorrorAmount). */
export interface BoardPlay {
  ids: Iterable<string>
  effect: LogBoardEffect
  primary?: string | null
  amount?: number
  horror?: number
  tokens?: boolean
  /** The played row's seq. */
  seq?: number
}

export const boardHighlightKey: InjectionKey<BoardHighlightStore> = Symbol('boardHighlight')

export function createBoardHighlightStore(): BoardHighlightStore {
  const hoveredIds = ref<ReadonlySet<string>>(new Set())
  const focusedTargetIds = ref<ReadonlySet<string>>(new Set())
  const activeCategory = ref<ActionCategory | null>(null)
  /* The places the log row being played back names (재생, transient). Kept apart from
   * hover so a real hover still works while a row plays; a threat row's places go in the
   * second set, which the places drawing an attacking enemy's ring show stronger. */
  const playingIds = ref<ReadonlySet<string>>(new Set())
  const playingThreatIds = ref<ReadonlySet<string>>(new Set())
  /* The row's one place the 재생 모달 sits beside (logPrimaryId): the places drawing it add
   * `playback-anchor`, and components.css gives one copy of it the CSS anchor name. */
  const playingPrimary = ref<string | null>(null)
  // Enemy hits by id: FX kind, damage dealt, row seq, drawn by the enemy card (PlaybackFx). One
  // per played row, several while a volley's hits overlap.
  const playingAttacks = ref<ReadonlyMap<string, BoardAttack>>(new Map())
  // An ally/investigator hit row's target and its damage/horror, drawn on its card (PlaybackFx).
  const playingHit = ref<({ id: string } & BoardHit) | null>(null)
  /* Damage rows on enemies queued for playback, by row seq: what of each is still to land. The
   * health on the map is shown without it, and each strike as it lands gives a point back
   * (damageLandsMs), so the health drops with the blows and not when the update arrives. Built
   * from the queue, not from a remembered health, so a reload (nothing queued) shows the state. */
  const held = ref<ReadonlyMap<number, { id: string; left: number }>>(new Map())
  const landing = new Map<number, ReturnType<typeof setTimeout>[]>()

  const setHeld = (seq: number, left: number | null) => {
    const next = new Map(held.value)
    const was = next.get(seq)
    if (!was) return
    if (left === null || left <= 0) next.delete(seq)
    else next.set(seq, { ...was, left })
    held.value = next
  }
  // The row starts playing on this enemy: its points land one by one with its strikes.
  const land = (seq: number, fx: AttackFx, amount: number) => {
    if (landing.has(seq) || !held.value.has(seq)) return
    landing.set(seq, damageLandsMs(fx, amount).map((ms) => setTimeout(() => setHeld(seq, (held.value.get(seq)?.left ?? 1) - 1), ms)))
  }
  const stopLanding = () => {
    for (const [seq, timers] of landing) {
      timers.forEach(clearTimeout)
      setHeld(seq, null)
    }
    landing.clear()
  }

  const setHoverIds = (ids: Iterable<string>) => {
    hoveredIds.value = new Set(ids)
  }

  const clearHover = () => {
    if (hoveredIds.value.size > 0) hoveredIds.value = new Set()
  }

  const setFocusedTargets = (category: ActionCategory | null, ids: Iterable<string>) => {
    activeCategory.value = category
    focusedTargetIds.value = new Set(ids)
  }

  const targetNumbers = ref<ReadonlyMap<string, number>>(new Map())
  const setTargetNumbers = (ids: readonly string[] | null) => {
    targetNumbers.value = new Map((ids ?? []).map((id, i) => [id, i + 1]))
  }
  const targetNumber = (id: string | null | undefined) => (id ? targetNumbers.value.get(id) ?? null : null)

  const clearFocusedTargets = () => {
    activeCategory.value = null
    if (focusedTargetIds.value.size > 0) focusedTargetIds.value = new Set()
  }

  const isHovered = (id: string | null | undefined) =>
    Boolean(id && hoveredIds.value.has(id))

  const isFocusedTarget = (id: string | null | undefined) =>
    Boolean(id && focusedTargetIds.value.has(id))

  /* The one place a played row's board effect (LOG_BOARD_EFFECTS) is applied: a new
   * effect is a case here, and the places it lights read it from this store. */
  const setPlaying = ({ ids, effect, primary = null, amount = 0, horror = 0, tokens = true, seq = 0 }: BoardPlay) => {
    clearPlaying()
    playingPrimary.value = primary
    switch (effect) {
      case 'ring':
        playingIds.value = new Set(ids)
        return
      case 'threat':
        playingThreatIds.value = new Set(ids)
        return
      case 'firearm':
      case 'blade':
      case 'spell':
      case 'explosion':
      case 'blunt':
        // The one hit takes the attack FX; the rest of the row (the attacker) rings.
        playingIds.value = new Set(ids)
        if (primary && amount > 0) {
          playingAttacks.value = new Map([[primary, { fx: effect, amount, seq }]])
          land(seq, effect, amount)
        }
        return
      case 'hit':
      case 'blast':
        // The one hit plays its card FX (damage slash / horror ghost); the source still rings.
        if (primary && (amount > 0 || horror > 0)) {
          playingIds.value = new Set(ids)
          playingHit.value = { id: primary, fx: effect, damage: amount, horror, tokens }
        } else {
          playingThreatIds.value = new Set(ids)
        }
        return
      default: {
        const unhandled: never = effect
        throw new Error(`unhandled board effect ${String(unhandled)}`)
      }
    }
  }

  const clearPlaying = () => {
    stopLanding()
    if (playingIds.value.size > 0) playingIds.value = new Set()
    if (playingThreatIds.value.size > 0) playingThreatIds.value = new Set()
    playingPrimary.value = null
    if (playingAttacks.value.size > 0) playingAttacks.value = new Map()
    playingHit.value = null
  }

  /* Any of the ids a place is known by: a card ref in a log row names a card by its
   * cardId, and a treachery's or enemy's entity id need not be it (logRefId). */
  const isPlayingThreat = (...ids: (string | null | undefined)[]) =>
    ids.some((id) => Boolean(id && playingThreatIds.value.has(id)))

  const isPlayingPrimary = (...ids: (string | null | undefined)[]) =>
    playingPrimary.value !== null && ids.includes(playingPrimary.value)

  const addPlayingAttack = (id: string, attack: BoardAttack) => {
    playingAttacks.value = new Map([...playingAttacks.value, [id, attack]])
    land(attack.seq, attack.fx, attack.amount)
  }

  const holdDamage = ({ id, seq, amount }: HeldHit) => {
    if (amount <= 0 || held.value.has(seq)) return
    held.value = new Map([...held.value, [seq, { id, left: amount }]])
  }

  const pruneHeld = (live: ReadonlySet<number>) => {
    const gone = [...held.value.keys()].filter((seq) => !live.has(seq) && !landing.has(seq))
    if (gone.length === 0) return
    const next = new Map(held.value)
    for (const seq of gone) next.delete(seq)
    held.value = next
  }

  const heldOf = (...ids: (string | null | undefined)[]) => {
    let sum = 0
    for (const { id, left } of held.value.values()) if (ids.includes(id)) sum += left
    return sum
  }

  /** The enemy attack FX and damage on the place known by any of these ids; null if none. */
  const attackOf = (...ids: (string | null | undefined)[]): BoardAttack | null => {
    for (const id of ids) {
      const hit = id ? playingAttacks.value.get(id) : undefined
      if (hit) return hit
    }
    return null
  }

  /** The damage an enemy attack row deals to the place known by any of these ids; 0 if none. */
  const shotOf = (...ids: (string | null | undefined)[]) => attackOf(...ids)?.amount ?? 0

  /** The damage/horror a hit row deals to the place known by any of these ids; null if none. */
  const hitOf = (...ids: (string | null | undefined)[]): BoardHit | null =>
    playingHit.value && ids.includes(playingHit.value.id)
      ? { fx: playingHit.value.fx, damage: playingHit.value.damage, horror: playingHit.value.horror, tokens: playingHit.value.tokens }
      : null

  // Hover (and playback): an action's targets keep the usable look and only the one
  // pointed at is hub-highlighted. What stays lit under the dim asks isFocusedTarget.
  // A threat row's place with no threat ring of its own (the investigator hit) gets the
  // hovered ring too; the places with one show it instead (they check isPlayingThreat).
  // The enemy hit likewise shows its FX instead (it checks shotOf / attackOf).
  const isHighlighted = (...ids: (string | null | undefined)[]) =>
    ids.some((id) => isHovered(id) || Boolean(id && (playingIds.value.has(id) || playingThreatIds.value.has(id))))

  return {
    hoveredIds: readonly(hoveredIds) as Readonly<Ref<ReadonlySet<string>>>,
    focusedTargetIds: readonly(focusedTargetIds) as Readonly<Ref<ReadonlySet<string>>>,
    activeCategory: readonly(activeCategory),
    setHoverIds,
    clearHover,
    setFocusedTargets,
    clearFocusedTargets,
    setTargetNumbers,
    targetNumber,
    isHovered,
    isFocusedTarget,
    isHighlighted,
    setPlaying,
    addPlayingAttack,
    clearPlaying,
    isPlayingThreat,
    isPlayingPrimary,
    shotOf,
    attackOf,
    hitOf,
    holdDamage,
    pruneHeld,
    heldOf,
  }
}

const fallbackStore = createBoardHighlightStore()

export function provideBoardHighlight(): BoardHighlightStore {
  const store = createBoardHighlightStore()
  provide(boardHighlightKey, store)
  return store
}

export function useBoardHighlight(): BoardHighlightStore {
  return inject(boardHighlightKey, fallbackStore)
}
