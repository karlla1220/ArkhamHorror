import { inject, provide, readonly, ref, type InjectionKey, type Ref } from 'vue'
import type { ActionCategory } from '@/arkham/interpreter'
import type { LogBoardEffect } from '@/arkham/interpreter/logPlayback'

export interface BoardHighlightStore {
  hoveredIds: Readonly<Ref<ReadonlySet<string>>>
  focusedTargetIds: Readonly<Ref<ReadonlySet<string>>>
  activeCategory: Readonly<Ref<ActionCategory | null>>
  setHoverIds: (ids: Iterable<string>) => void
  clearHover: () => void
  setFocusedTargets: (category: ActionCategory | null, ids: Iterable<string>) => void
  clearFocusedTargets: () => void
  isHovered: (id: string | null | undefined) => boolean
  isFocusedTarget: (id: string | null | undefined) => boolean
  isHighlighted: (...ids: (string | null | undefined)[]) => boolean
  setPlaying: (ids: Iterable<string>, effect: LogBoardEffect, primary?: string | null) => void
  clearPlaying: () => void
  isPlayingThreat: (...ids: (string | null | undefined)[]) => boolean
  isPlayingPrimary: (...ids: (string | null | undefined)[]) => boolean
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
  const setPlaying = (ids: Iterable<string>, effect: LogBoardEffect, primary: string | null = null) => {
    clearPlaying()
    playingPrimary.value = primary
    switch (effect) {
      case 'ring':
        playingIds.value = new Set(ids)
        return
      case 'threat':
        playingThreatIds.value = new Set(ids)
        return
      default: {
        const unhandled: never = effect
        throw new Error(`unhandled board effect ${String(unhandled)}`)
      }
    }
  }

  const clearPlaying = () => {
    if (playingIds.value.size > 0) playingIds.value = new Set()
    if (playingThreatIds.value.size > 0) playingThreatIds.value = new Set()
    playingPrimary.value = null
  }

  /* Any of the ids a place is known by: a card ref in a log row names a card by its
   * cardId, and a treachery's or enemy's entity id need not be it (logRefId). */
  const isPlayingThreat = (...ids: (string | null | undefined)[]) =>
    ids.some((id) => Boolean(id && playingThreatIds.value.has(id)))

  const isPlayingPrimary = (...ids: (string | null | undefined)[]) =>
    playingPrimary.value !== null && ids.includes(playingPrimary.value)

  // Hover (and playback): an action's targets keep the usable look and only the one
  // pointed at is hub-highlighted. What stays lit under the dim asks isFocusedTarget.
  // A threat row's place with no threat ring of its own (the investigator hit) gets the
  // hovered ring too; the places with one show it instead (they check isPlayingThreat).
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
    isHovered,
    isFocusedTarget,
    isHighlighted,
    setPlaying,
    clearPlaying,
    isPlayingThreat,
    isPlayingPrimary,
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
