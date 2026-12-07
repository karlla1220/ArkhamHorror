import {
  computed,
  inject,
  provide,
  reactive,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from 'vue'
import {
  interpretGameChoices,
  type ActionCategory,
  type ActionHubViewModel,
  type EntityRef,
  type InterpretedChoice,
} from '@/arkham/interpreter'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import type { Game } from '@/arkham/types/Game'

export interface RenderConservationStatus {
  rawCount: number
  renderedIndices: number[]
  unrenderedIndices: number[]
  duplicateIndices: number[]
}

export interface ActionHubContext {
  hub: ComputedRef<ActionHubViewModel>
  activePickerCategory: Ref<ActionCategory | null>
  activePickerEnemyId: Ref<string | null>
  activePickerEntityId: Ref<string | null>
  openCategoryPicker: (category: ActionCategory) => void
  openEnemyPicker: (enemyId: string) => void
  openEntityPicker: (entityId: string) => void
  closePicker: () => void
  choicesForCategory: (category: ActionCategory) => InterpretedChoice[]
  choicesForEnemy: (enemyId: string) => InterpretedChoice[]
  choicesForEntity: (entityId: string) => InterpretedChoice[]
  /** Render-registration conservation: each primary UI surface registers the backend choice indices it renders. */
  registerRenderedIndices: (surfaceId: string, indices: Iterable<number>) => void
  unregisterRenderedSurface: (surfaceId: string) => void
  renderConservation: ComputedRef<RenderConservationStatus>
  /** Remembers the asset/ability sourceRef that initiated an inAction sub-target prompt (e.g. .38 Special Fight). */
  lastActionSourceRef: Ref<EntityRef | null>
  rememberActionSource: (source: EntityRef | null) => void
}

export const actionHubKey: InjectionKey<ActionHubContext> = Symbol('actionHub')

export function createActionHub(
  game: () => Game,
  playerId: () => string,
): ActionHubContext {
  const hub = computed<ActionHubViewModel>(() => interpretGameChoices(game(), playerId()))
  const activePickerCategory = ref<ActionCategory | null>(null)
  const activePickerEnemyId = ref<string | null>(null)
  const activePickerEntityId = ref<string | null>(null)
  const lastActionSourceRef = ref<EntityRef | null>(null)
  const boardHighlight = useBoardHighlight()

  const rememberActionSource = (source: EntityRef | null) => {
    lastActionSourceRef.value = source
  }

  // Live render registry: maps primary surfaceId -> Set of backend choice indices currently rendered.
  const renderedBySurface = reactive<Record<string, number[]>>({})

  // Close transient client-side pickers & board focus highlights whenever the backend advances.
  // Also clear remembered weapon/ability source once we return to a main player action window
  // or change phase/player (keeping it across sub-target ChooseOne[FightLabel] prompts even
  // when backend `game.inAction` is still false).
  watch(
    () => [game().scenarioSteps, game().phase, playerId(), hub.value.envelope?.rawQuestion] as const,
    ([, nextPhase, nextPlayer], prev) => {
      activePickerCategory.value = null
      activePickerEnemyId.value = null
      activePickerEntityId.value = null
      boardHighlight.clearFocusedTargets()
      boardHighlight.clearHover()
      const phaseChanged = prev && prev[1] !== nextPhase
      const playerChanged = prev && prev[2] !== nextPlayer
      if (hub.value.windowKind === 'action' || phaseChanged || playerChanged) {
        lastActionSourceRef.value = null
      }
    },
  )

  const registerRenderedIndices = (surfaceId: string, indices: Iterable<number>) => {
    renderedBySurface[surfaceId] = Array.from(new Set(indices)).sort((a, b) => a - b)
  }

  const unregisterRenderedSurface = (surfaceId: string) => {
    delete renderedBySurface[surfaceId]
  }

  const renderConservation = computed<RenderConservationStatus>(() => {
    const rawCount = hub.value.allChoices.length
    const counts = new Map<number, number>()
    for (const list of Object.values(renderedBySurface)) {
      for (const idx of list) {
        counts.set(idx, (counts.get(idx) ?? 0) + 1)
      }
    }
    const renderedIndices = Array.from(counts.keys()).sort((a, b) => a - b)
    const unrenderedIndices: number[] = []
    const duplicateIndices: number[] = []
    for (let i = 0; i < rawCount; i++) {
      const c = counts.get(i) ?? 0
      if (c === 0) unrenderedIndices.push(i)
      else if (c > 1) duplicateIndices.push(i)
    }
    return {
      rawCount,
      renderedIndices,
      unrenderedIndices,
      duplicateIndices,
    }
  })

  const openCategoryPicker = (category: ActionCategory) => {
    activePickerEnemyId.value = null
    activePickerEntityId.value = null
    activePickerCategory.value = category
  }

  const openEnemyPicker = (enemyId: string) => {
    activePickerCategory.value = null
    activePickerEntityId.value = null
    activePickerEnemyId.value = enemyId
  }

  const openEntityPicker = (entityId: string) => {
    activePickerCategory.value = null
    activePickerEnemyId.value = null
    activePickerEntityId.value = entityId
  }

  const closePicker = () => {
    activePickerCategory.value = null
    activePickerEnemyId.value = null
    activePickerEntityId.value = null
  }

  const choicesForCategory = (category: ActionCategory): InterpretedChoice[] => {
    const dock = hub.value.actionDock
    if (category === 'endTurn') return dock.endTurn ? [dock.endTurn] : []
    return dock[category]
  }

  const choicesForEnemy = (enemyId: string): InterpretedChoice[] => {
    return hub.value.allChoices.filter(
      (choice) =>
        (choice.targetRef?.kind === 'enemy' && choice.targetRef.id === enemyId) ||
        (choice.sourceRef?.kind === 'enemy' && choice.sourceRef.id === enemyId),
    )
  }

  const choicesForEntity = (entityId: string): InterpretedChoice[] => {
    return hub.value.allChoices.filter(
      (choice) => choice.targetRef?.id === entityId || choice.sourceRef?.id === entityId,
    )
  }

  return {
    hub,
    activePickerCategory,
    activePickerEnemyId,
    activePickerEntityId,
    openCategoryPicker,
    openEnemyPicker,
    openEntityPicker,
    closePicker,
    choicesForCategory,
    choicesForEnemy,
    choicesForEntity,
    registerRenderedIndices,
    unregisterRenderedSurface,
    renderConservation,
    lastActionSourceRef,
    rememberActionSource,
  }
}

export function provideActionHub(
  game: () => Game,
  playerId: () => string,
): ActionHubContext {
  const ctx = createActionHub(game, playerId)
  provide(actionHubKey, ctx)
  return ctx
}

export function useActionHub(
  game?: () => Game,
  playerId?: () => string,
): ActionHubContext {
  const injected = inject(actionHubKey, null)
  if (injected) return injected
  if (!game || !playerId) {
    throw new Error('useActionHub() requires provideActionHub() ancestor or explicit (game, playerId) getters')
  }
  return createActionHub(game, playerId)
}
