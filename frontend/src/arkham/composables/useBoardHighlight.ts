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
}

export const boardHighlightKey: InjectionKey<BoardHighlightStore> = Symbol('boardHighlight')

export function createBoardHighlightStore(): BoardHighlightStore {
  const hoveredIds = ref<ReadonlySet<string>>(new Set())
  const focusedTargetIds = ref<ReadonlySet<string>>(new Set())
  const activeCategory = ref<ActionCategory | null>(null)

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

  // Hover only: an action's targets keep the usable look and only the one
  // pointed at is hub-highlighted. What stays lit under the dim asks isFocusedTarget.
  const isHighlighted = isHovered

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
