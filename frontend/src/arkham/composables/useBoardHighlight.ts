import { inject, provide, readonly, ref, type InjectionKey, type Ref } from 'vue'
import type { ActionCategory } from '@/arkham/interpreter'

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
  isHighlighted: (id: string | null | undefined) => boolean
  setPlaying: (ids: Iterable<string>, threat: boolean) => void
  clearPlaying: () => void
  isPlayingThreat: (id: string | null | undefined) => boolean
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

  const setPlaying = (ids: Iterable<string>, threat: boolean) => {
    playingIds.value = threat ? new Set() : new Set(ids)
    playingThreatIds.value = threat ? new Set(ids) : new Set()
  }

  const clearPlaying = () => {
    if (playingIds.value.size > 0) playingIds.value = new Set()
    if (playingThreatIds.value.size > 0) playingThreatIds.value = new Set()
  }

  const isPlayingThreat = (id: string | null | undefined) =>
    Boolean(id && playingThreatIds.value.has(id))

  // Hover (and playback): an action's targets keep the usable look and only the one
  // pointed at is hub-highlighted. What stays lit under the dim asks isFocusedTarget.
  // A threat row's place with no threat ring of its own (the investigator hit) gets the
  // hovered ring too; the places with one show it instead (they check isPlayingThreat).
  const isHighlighted = (id: string | null | undefined) =>
    isHovered(id) || Boolean(id && (playingIds.value.has(id) || playingThreatIds.value.has(id)))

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
