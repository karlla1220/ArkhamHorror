import {
  computed,
  inject,
  provide,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from 'vue'
import {
  interpretGameChoices,
  isBoardSurface,
  type ActionCategory,
  type ActionHubViewModel,
  type EntityRef,
  type InterpretedChoice,
} from '@/arkham/interpreter'
import { useBoardHighlight, type BoardHighlightStore } from '@/arkham/composables/useBoardHighlight'
import type { Game } from '@/arkham/types/Game'
import { shareUnchanged } from '@/arkham/shareUnchanged'
import type { Question } from '@/arkham/types/Question'
import { actionsToList } from '@/arkham/types/Action'
import { type ArkhamKey, keysMatch } from '@/arkham/types/Key'
import { type Message, MessageType } from '@/arkham/types/Message'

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
  /** An action is read before it is spent: an action ability picked straight off a
   *  card, a tile or the top bar opens that card's list instead. True when it did. */
  confirmAction: (index: number) => boolean
  /** Remembers the asset/ability sourceRef that initiated an inAction sub-target prompt (e.g. .38 Special Fight). */
  lastActionSourceRef: Ref<EntityRef | null>
  rememberActionSource: (source: EntityRef | null) => void
}

export const actionHubKey: InjectionKey<ActionHubContext> = Symbol('actionHub')

/** Whether a choice is about one of these things: listed by index, naming one of the ids (entity
 *  or card ids, through its highlight ids), or picking one of the keys. A KeyLabel carries the key
 *  itself and no entity ref, so it is matched on the key, as Key.vue does. */
export function choiceIsAbout(
  c: InterpretedChoice,
  about: { indexes?: ReadonlySet<number>; ids?: ReadonlySet<string>; keys?: readonly ArkhamKey[] },
): boolean {
  if (about.indexes?.has(c.index)) return true
  if (about.ids && c.highlightIds.some((id) => about.ids?.has(id))) return true
  const message = c.message
  return message.tag === MessageType.KEY_LABEL && (about.keys ?? []).some((k) => keysMatch(message.key, k))
}

/** Every choice left that does something is about these things, and there is one: a place that
 *  holds them may open by itself, since the board shows nothing else to click. */
export function onlyChoicesAbout(all: readonly InterpretedChoice[], isAbout: (c: InterpretedChoice) => boolean): boolean {
  const actionable = all.filter((c) => !isInertChoice(c))
  return actionable.length > 0 && actionable.every(isAbout)
}

/** A question's read-only rows (flavour, a greyed-out option, a tooltip): nothing to do. */
const INERT_CHOICES = new Set<string>([MessageType.INFO, MessageType.INVALID_LABEL, MessageType.TOOLTIP_LABEL])
export const isInertMessage = (m: Message): boolean => INERT_CHOICES.has(m.tag)
export const isInertChoice = (c: InterpretedChoice): boolean => isInertMessage(c.message)

/** The enemy a choice is about: its target if that is an enemy, else its source. */
export const enemyOfChoice = (c: InterpretedChoice): string | null =>
  c.targetRef?.kind === 'enemy' ? c.targetRef.id : c.sourceRef?.kind === 'enemy' ? c.sourceRef.id : null

export function createActionHub(
  game: () => Game,
  playerId: () => string,
  // Pass the store when the caller also provides it: inject() in the providing
  // component returns the fallback store, which nothing renders from.
  highlightStore?: BoardHighlightStore,
): ActionHubContext {
  const solo = inject<Ref<boolean>>('solo', ref(false))
  // Rebuilt for every new game; what reads as before keeps its objects, so consumers stop there.
  const hub = computed<ActionHubViewModel>((prev) =>
    shareUnchanged(prev, interpretGameChoices(game(), playerId(), { solo: solo.value })))
  const activePickerCategory = ref<ActionCategory | null>(null)
  const activePickerEnemyId = ref<string | null>(null)
  const activePickerEntityId = ref<string | null>(null)
  const lastActionSourceRef = ref<EntityRef | null>(null)
  const boardHighlight = highlightStore ?? useBoardHighlight()

  const rememberActionSource = (source: EntityRef | null) => {
    lastActionSourceRef.value = source
  }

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
      if (hub.value.surface === 'actions' || hub.value.envelope?.isPlayerWindow || phaseChanged || playerChanged) {
        lastActionSourceRef.value = null
      }
    },
  )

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

  const choicesForCategory = (category: ActionCategory): InterpretedChoice[] =>
    hub.value.allChoices.filter((c) => c.kind === 'action' && c.actionCategory === category)

  const choicesForEnemy = (enemyId: string): InterpretedChoice[] => {
    return hub.value.allChoices.filter((choice) => enemyOfChoice(choice) === enemyId)
  }

  const choicesForEntity = (entityId: string): InterpretedChoice[] => {
    return hub.value.allChoices.filter(
      (choice) => choice.targetRef?.id === entityId || choice.sourceRef?.id === entityId,
    )
  }

  const confirmAction = (index: number): boolean => {
    // Only on the board: a question modal's own buttons are already the choice.
    if (!isBoardSurface(hub.value.surface)) return false
    const choice = hub.value.allChoices.find((c) => c.index === index)
    const type = choice?.ability?.type
    if (!choice || type?.tag !== 'ActionAbility') return false
    // Moving has its own board flow (the destination is the confirmation).
    if (actionsToList(type.actions).includes('Move')) return false
    const entityId = choice.sourceRef?.id ?? choice.targetRef?.id
    if (!entityId) return false
    openEntityPicker(entityId)
    return true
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
    confirmAction,
    lastActionSourceRef,
    rememberActionSource,
  }
}

const boardGameKey: InjectionKey<ComputedRef<Game>> = Symbol('boardGame')

/** The game the board draws, for what is drawn many times or on every screen. As a `game` prop
 *  it is a new object on every update and re-renders its component each time; read here, inside
 *  a computed, it re-renders only when the computed's result changes. So: no read of it in a
 *  template, and a computed that builds an object or array returns the old one while equal
 *  (shareUnchanged). */
export function useBoardGame(): ComputedRef<Game> {
  const game = inject(boardGameKey, null)
  if (!game) throw new Error('useBoardGame() requires a provideActionHub() ancestor')
  return game
}

export function provideActionHub(
  game: () => Game,
  playerId: () => string,
  highlightStore?: BoardHighlightStore,
): ActionHubContext {
  const ctx = createActionHub(game, playerId, highlightStore)
  provide(actionHubKey, ctx)
  provide(boardGameKey, computed(game))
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

export const tableStatusKey: InjectionKey<ComputedRef<ActionHubViewModel>> = Symbol('tableStatus')

/** Whom the table waits on, read off the question map the backend last sent. The board
 *  shows another one behind a reveal (this seat's question held back) and while an answer
 *  or undo is in flight (blanked); the table still waits on what the backend said. */
export function provideTableStatus(
  game: () => Game,
  playerId: () => string,
  backendQuestion: () => Record<string, Question> | null,
  board: ComputedRef<ActionHubViewModel>,
): ComputedRef<ActionHubViewModel> {
  const solo = inject<Ref<boolean>>('solo', ref(false))
  const status = computed<ActionHubViewModel>((prev) => {
    const question = backendQuestion()
    const g = game()
    return !question || question === g.question
      ? board.value
      : shareUnchanged(prev, interpretGameChoices({ ...g, question }, playerId(), { solo: solo.value }))
  })
  provide(tableStatusKey, status)
  return status
}

/** The table-status hub; outside a scenario board (nothing provides it) the board's own. */
export function useTableStatus(game: () => Game, playerId: () => string): ComputedRef<ActionHubViewModel> {
  return inject(tableStatusKey, null) ?? useActionHub(game, playerId).hub
}

/** Whether this seat has something to answer in the question map the backend last sent
 *  (the table status' source): what an open reveal holds back. Solo answers every seat. */
export function questionBehindReveal(
  game: Game,
  backendQuestion: Record<string, Question> | null,
  playerId: string,
  solo: boolean,
): boolean {
  if (!backendQuestion) return false
  return interpretGameChoices({ ...game, question: backendQuestion }, playerId, { solo }).seatQuestions.some(
    (s) => s.choiceCount > 0 && (solo || s.playerId === playerId),
  )
}
