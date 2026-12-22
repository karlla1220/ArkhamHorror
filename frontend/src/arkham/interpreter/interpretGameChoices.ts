import { gameState } from '@/arkham/liveGame'
import { toRaw } from 'vue'
import { abilityNeedsGhostModal } from '@/arkham/ghostAbility'
import { isCollectionSearch } from '@/arkham/collectionSearch'
import { pendingDraws } from '@/arkham/pendingDraws'
import { deckTopOwnsChoices, discardOwnsChoices } from '@/arkham/pileChoice'
import { putBackInAnyOrderPicks } from '@/arkham/putBackInAnyOrder'
import { storyCardChoiceRead as findStoryCardChoiceRead, storyCardRead as findStoryCardRead } from '@/arkham/storyCardRead'
import type { Ability, AbilityType } from '@/arkham/types/Ability'
import { actionsToList, type Action } from '@/arkham/types/Action'
import { toCardContents } from '@/arkham/types/Card'
import { choices as gameChoices, damageAssignmentTokens, type Game } from '@/arkham/types/Game'
import { MessageType, type AbilityLabel, type Component, type TargetLabel } from '@/arkham/types/Message'
import { QuestionType } from '@/arkham/types/Question'
import { proxyOriginId, type Source } from '@/arkham/types/Source'
import { findAgendaActAdvance, findResolvingAgendaAct } from './agendaActAdvance'
import { hiddenPerils, resolvesHiddenPeril } from './peril'
import {
  collectMessageTags,
  extractWindowTags,
  findInvestigatorIdForPlayer,
  resolveEntityByTagAndId,
  resolveSourceEntity,
  resolveTargetEntity,
  unwrapQuestion,
  playsCard,
} from './protocolEnvelope'
import type {
  AgendaActSpotlight,
  ActionCategory,
  ActionHubViewModel,
  ChoiceConservationReport,
  ChoiceKind,
  DamageAssignmentSummary,
  EntityRef,
  IndexedChoice,
  InterpretedChoice,
  QuestionEnvelope,
  ReactionStackBuckets,
  SeatQuestionSummary,
  Surface,
  TriggerKind,
} from './types'

type LeafAbilityType = Exclude<AbilityType, { tag: 'Objective' } | { tag: 'DelayedAbility' }>

/** Looks through Objective / DelayedAbility wrappers to the ability type they carry. */
function unwrapAbilityType(type: AbilityType): { leafType: LeafAbilityType; isObjective: boolean } {
  if (type.tag === 'Objective') return { ...unwrapAbilityType(type.abilityType), isObjective: true }
  if (type.tag === 'DelayedAbility') return unwrapAbilityType(type.abilityType)
  return { leafType: type, isObjective: false }
}

const ENEMY_LABEL_ACTION: Record<
  MessageType.FIGHT_LABEL | MessageType.FIGHT_LABEL_WITH_SKILL | MessageType.EVADE_LABEL | MessageType.EVADE_LABEL_WITH_SKILL | MessageType.ENGAGE_LABEL,
  { action: Action; category: ActionCategory }
> = {
  [MessageType.FIGHT_LABEL]: { action: 'Fight', category: 'fight' },
  [MessageType.FIGHT_LABEL_WITH_SKILL]: { action: 'Fight', category: 'fight' },
  [MessageType.EVADE_LABEL]: { action: 'Evade', category: 'evade' },
  [MessageType.EVADE_LABEL_WITH_SKILL]: { action: 'Evade', category: 'evade' },
  [MessageType.ENGAGE_LABEL]: { action: 'Engage', category: 'engage' },
}

const ACTION_PRIORITY: Array<{ action: string; category: ActionCategory }> = [
  { action: 'Fight', category: 'fight' },
  { action: 'Evade', category: 'evade' },
  { action: 'Engage', category: 'engage' },
  { action: 'Investigate', category: 'investigate' },
  { action: 'Parley', category: 'parley' },
  { action: 'Explore', category: 'explore' },
  { action: 'Resign', category: 'resign' },
  { action: 'Move', category: 'move' },
  { action: 'Play', category: 'playCard' },
  { action: 'Draw', category: 'draw' },
  { action: 'Resource', category: 'resource' },
]

function categorizeActions(actions: Action[]): ActionCategory {
  for (const { action, category } of ACTION_PRIORITY) {
    if (actions.includes(action)) return category
  }
  return 'cardAbility'
}

function collectHighlightIds(...refs: Array<EntityRef | null | undefined>): string[] {
  const ids = new Set<string>()
  for (const ref of refs) {
    if (!ref) continue
    if (ref.id) ids.add(ref.id)
    if (ref.cardId) ids.add(ref.cardId)
  }
  return Array.from(ids)
}

function isDamageOrHorrorComponent(component: Component): boolean {
  return (
    (component.tag === 'InvestigatorComponent' || component.tag === 'AssetComponent') &&
    (component.tokenType === 'DamageToken' || component.tokenType === 'HorrorToken')
  )
}

function resolveComponentEntity(game: Game, component: Component): EntityRef {
  switch (component.tag) {
    case 'InvestigatorComponent':
    case 'InvestigatorDeckComponent':
      return resolveEntityByTagAndId(game, 'InvestigatorTarget', component.investigatorId)
    case 'AssetComponent':
      return resolveEntityByTagAndId(game, 'AssetTarget', component.assetId)
  }
}

/** Tags of the messages a choice resolves (top level only), as `collectMessageTags` names them. */
function resolvedTags(message: { messages?: unknown[] }): string[] {
  return collectMessageTags(message.messages, 1)
}

/* The engine's timing points that belong to a skill test: committing, the chaos token,
 * the test's steps, passing or failing it, and the fast window inside it (where its
 * boosts are). An ability offered at one of these is about the test and stays on the
 * test screen; one offered at any other point (an enemy defeated, an act's objective)
 * is resolved where it would be outside a test. Engine window names (Arkham/Window.hs). */
export const SKILL_TEST_WINDOWS: ReadonlySet<string> = new Set([
  'SkillTest',
  'SkillTestStep',
  'InitiatedSkillTest',
  'WouldPerformRevelationSkillTest',
  'CommittedCard',
  'CommittedCards',
  'CommittingCardsFromHandToSkillTestStep',
  'DrawChaosToken',
  'WouldRevealChaosToken',
  'WouldRevealChaosTokens',
  'RevealChaosToken',
  'RevealChaosTokensDuringSkillTest',
  'RevealChaosTokenEffect',
  'RevealChaosTokenEventEffect',
  'RevealChaosTokenSkillEffect',
  'RevealChaosTokenTreacheryEffect',
  'RevealChaosTokenAssetAbilityEffect',
  'RevealChaosTokenWithNegativeModifier',
  'ResolvesChaosToken',
  'IgnoreChaosToken',
  'CancelChaosToken',
  'WouldPassSkillTest',
  'WouldFailSkillTest',
  'PassSkillTest',
  'FailSkillTest',
  'FailSkillTestAtOrLess',
  'PassInvestigationSkillTest',
  'FailInvestigationSkillTest',
  'SuccessfulAttackEnemy',
  'SuccessfulEvadeEnemy',
  'SuccessfulInvestigation',
  'FastPlayerWindow',
])

/* A skill test applying its results (ST.7) and ending: the engine is still running the
 * test, but its view is settled -- nothing on the test screen is left to decide. What it
 * sets off -- the order its results resolve in, an act's objective, damage to assign,
 * "after the test" effects -- is asked where it would be outside a test, and the test
 * screen steps aside. Read off the engine's own step. */
export function skillTestResolving(game: Game): boolean {
  const step = game.skillTest?.step
  return step === 'ApplySkillTestResultsStep' || step === 'SkillTestEndsStep'
}

/* Whether a question asked while a skill test is open is the test's own: its controls
 * (draw, apply), a commit, or an ability at one of SKILL_TEST_WINDOWS. Anything else --
 * an act's choice, a card's labels, a target, a reaction to something else -- is not,
 * and is shown as it would be outside a test. Read off the question and the open test (`game.skillTest`), both state. */
export function questionConcernsSkillTest(game: Game, envelope: QuestionEnvelope | null): boolean {
  if (!game.skillTest || !envelope || skillTestResolving(game)) return false
  // An ability names the timing point it was offered at; older fixtures spell it `tag`.
  const windowsOf = (m: { windows?: unknown[] }) =>
    (m.windows ?? []).map((w) => (w as { windowType?: { tag?: string }; tag?: string })?.windowType?.tag ?? (w as { tag?: string })?.tag)
  let triggeredElsewhere = false
  const about = envelope.indexedChoices.some(({ message }) => {
    const tags = resolvedTags(message as { messages?: unknown[] })
    switch (message.tag) {
      case MessageType.START_SKILL_TEST_BUTTON:
      case MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON:
        return true
      case MessageType.TARGET_LABEL:
        // A commit, or paying for an ability used in the test.
        return isSkillTestCommitChoice(game, message, resolveTargetEntity(game, message.target), envelope) || tags.includes('PayCost')
      case MessageType.ABILITY_LABEL: {
        const windows = windowsOf(message)
        if (windows.some((tag) => tag && SKILL_TEST_WINDOWS.has(tag))) return true
        if (windows.length > 0) triggeredElsewhere = true
        return false
      }
      default:
        return false
    }
  })
  if (about) return true
  // The backend opens the test's fast window as a plain FastPlayerWindow (SkillTest/Runner.hs),
  // naming no test, so whose window it is comes from game state: a window asked while
  // `game.skillTest` is open is the test's (checked above). An ability in it that answers
  // another event names that event's window instead (an act's objective), and is not the test's.
  return envelope.isWindow && !triggeredElsewhere
}

function isSkillTestCommitChoice(
  game: Game,
  choice: TargetLabel,
  targetRef: EntityRef | null,
  envelope: QuestionEnvelope,
): boolean {
  if (!game.skillTest) return false
  const tags = resolvedTags(choice)
  if (tags.includes('SkillTestCommitCard') || tags.includes('SkillTestUncommitCard')) return true
  // Never misclassify Fast card plays (e.g. InitiatePlayCardWithWindows in FastPlayerWindow) as skill test commits.
  if (playsCard(tags)) return false
  if (envelope.isWindow) return false
  if (game.skillTest.step === 'CommitCardsFromHandToSkillTestStep' && targetRef?.inHand) {
    return true
  }
  return false
}

function classifyAbilityLabel(
  game: Game,
  index: number,
  message: AbilityLabel,
  envelope: QuestionEnvelope,
): InterpretedChoice {
  const ability: Ability = message.ability
  const { leafType, isObjective } = unwrapAbilityType(ability.type)
  const sourceRef = resolveSourceEntity(game, ability.source, ability.cardCode)
  const targetRef = resolveTargetEntity(game, ability.target)
  const proxyId = proxyOriginId(ability.source)
  const highlightIds = collectHighlightIds(sourceRef, targetRef)
  if (proxyId && !highlightIds.includes(proxyId)) highlightIds.push(proxyId)

  const windowTags = extractWindowTags(message.windows)
  const labelHint = ability.tooltip ?? null

  const base = {
    index,
    message,
    actions: [] as Action[],
    ability,
    sourceRef,
    targetRef,
    highlightIds,
    windowTags,
    labelHint,
    isBasic: Boolean(ability.basic),
    isSkipOrDone: false,
    finishesMulligan: false,
    tokenType: null,
    auxiliary: false,
    isFallback: false,
    fallbackReason: null,
  }

  if (isObjective) {
    return {
      ...base,
      kind: 'trigger',
      actionCategory: null,
      triggerKind: 'objective',
    }
  }

  switch (leafType.tag) {
    case 'ActionAbility': {
      const actions = actionsToList(leafType.actions)
      const actionCategory = categorizeActions(actions)
      return {
        ...base,
        kind: 'action',
        actionCategory,
        triggerKind: null,
        actions,
      }
    }

    case 'ServitorAbility': {
      const actions = [leafType.action]
      const actionCategory = categorizeActions(actions)
      return {
        ...base,
        kind: 'action',
        actionCategory,
        triggerKind: null,
        actions,
      }
    }

    case 'ForcedAbility':
    case 'ForcedAbilityWithCost':
    case 'SilentForcedAbility':
    case 'Haunted':
    case 'Cosmos':
    case 'CustomKeywordAbility': {
      return {
        ...base,
        kind: 'trigger',
        actionCategory: null,
        triggerKind: 'forced',
        labelHint:
          labelHint ??
          (leafType.tag === 'CustomKeywordAbility' ? leafType.keyword : null),
      }
    }

    case 'ReactionAbility':
    case 'CustomizationReaction':
    case 'ConstantReaction': {
      return {
        ...base,
        kind: 'trigger',
        actionCategory: null,
        triggerKind: leafType.tag === 'ConstantReaction' ? 'constant' : 'reaction',
        labelHint:
          labelHint ??
          ('label' in leafType && typeof leafType.label === 'string' ? leafType.label : null),
      }
    }

    case 'FastAbility': {
      return {
        ...base,
        kind: 'trigger',
        actionCategory: null,
        triggerKind: 'fast',
      }
    }

    case 'AbilityEffect': {
      if (envelope.isPlayerWindow) {
        return {
          ...base,
          kind: 'action',
          actionCategory: 'cardAbility',
          triggerKind: null,
        }
      }
      return {
        ...base,
        kind: 'trigger',
        actionCategory: null,
        triggerKind: 'other',
      }
    }

    case 'ConstantAbility': {
      return {
        ...base,
        kind: 'trigger',
        actionCategory: null,
        triggerKind: 'other',
      }
    }

    default: {
      const _exhaustive: never = leafType
      void _exhaustive
      return {
        ...base,
        kind: 'fallback',
        actionCategory: null,
        triggerKind: null,
        isFallback: true,
        fallbackReason: `Unclassified AbilityType: ${(leafType as { tag?: string })?.tag ?? 'unknown'}`,
      }
    }
  }
}

function classifySingleChoice(
  game: Game,
  indexed: IndexedChoice,
  envelope: QuestionEnvelope,
): InterpretedChoice {
  const { index, message } = indexed
  const makeBase = (
    overrides: Partial<InterpretedChoice> & { kind: ChoiceKind },
  ): InterpretedChoice => ({
    index,
    message,
    actionCategory: null,
    triggerKind: null,
    actions: [],
    ability: null,
    sourceRef: null,
    targetRef: null,
    highlightIds: [],
    windowTags: [],
    labelHint: null,
    isBasic: false,
    isSkipOrDone: false,
    finishesMulligan: false,
    tokenType: null,
    auxiliary: false,
    isFallback: false,
    fallbackReason: null,
    ...overrides,
  })

  switch (message.tag) {
    case MessageType.END_TURN_BUTTON:
      return makeBase({
        kind: 'action',
        actionCategory: 'endTurn',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'End Turn',
      })

    case MessageType.SKIP_TRIGGERS_BUTTON:
      return makeBase({
        kind: 'skip',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'Skip Triggers',
        isSkipOrDone: true,
      })

    case MessageType.START_SKILL_TEST_BUTTON:
      return makeBase({
        kind: 'startTest',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'Start Skill Test',
      })

    case MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON:
      return makeBase({
        kind: 'applyResults',
        labelHint: 'Apply Skill Test Results',
      })

    case MessageType.FIGHT_LABEL:
    case MessageType.FIGHT_LABEL_WITH_SKILL:
    case MessageType.EVADE_LABEL:
    case MessageType.EVADE_LABEL_WITH_SKILL:
    case MessageType.ENGAGE_LABEL: {
      const action = ENEMY_LABEL_ACTION[message.tag]
      const targetRef = resolveEntityByTagAndId(game, 'EnemyTarget', message.enemyId)
      // Not the turn's basic action but a target asked for one already under way (.38 Special's fight).
      const isActionSubTarget =
        !envelope.isPlayerWindow &&
        (game.inAction ||
          !envelope.indexedChoices.some((c) => c.message.tag === MessageType.END_TURN_BUTTON))
      const sourceRef =
        isActionSubTarget && envelope.sources[0]
          ? resolveSourceEntity(game, envelope.sources[0], null)
          : null
      return makeBase({
        kind: isActionSubTarget ? 'target' : 'action',
        actionCategory: action.category,
        actions: [action.action],
        sourceRef,
        targetRef,
        highlightIds: collectHighlightIds(targetRef),
        isBasic: !isActionSubTarget,
        labelHint: action.action,
      })
    }

    case MessageType.COMPONENT_LABEL:
    case MessageType.AUXILIARY_COMPONENT_LABEL: {
      const component = message.component
      const targetRef = resolveComponentEntity(game, component)
      const highlightIds = collectHighlightIds(targetRef)
      const tokenType = component.tag === 'InvestigatorDeckComponent' ? null : component.tokenType
      const auxiliary = message.tag === MessageType.AUXILIARY_COMPONENT_LABEL

      if (isDamageOrHorrorComponent(component)) {
        return makeBase({
          kind: 'soak',
          targetRef,
          highlightIds,
          tokenType,
          auxiliary,
          labelHint: tokenType,
        })
      }

      if (component.tag === 'InvestigatorDeckComponent') {
        return makeBase({
          kind: 'action',
          actionCategory: 'draw',
          actions: ['Draw'],
          targetRef,
          highlightIds,
          auxiliary,
          isBasic: true,
          labelHint: 'Draw',
        })
      }

      if (
        component.tag === 'InvestigatorComponent' &&
        tokenType === 'ResourceToken' &&
        envelope.isPlayerWindow
      ) {
        return makeBase({
          kind: 'action',
          actionCategory: 'resource',
          actions: ['Resource'],
          targetRef,
          highlightIds,
          tokenType,
          auxiliary,
          isBasic: true,
          labelHint: 'Take Resource',
        })
      }

      // Non-standard component choice (e.g. ClueToken / DoomToken / Asset resource click)
      return makeBase({
        kind: envelope.isPlayerWindow ? 'action' : 'target',
        actionCategory: envelope.isPlayerWindow ? 'cardAbility' : null,
        targetRef,
        highlightIds,
        tokenType,
        auxiliary,
        labelHint: tokenType,
      })
    }

    case MessageType.ABILITY_LABEL:
      return classifyAbilityLabel(game, index, message, envelope)

    case MessageType.TARGET_LABEL: {
      const targetRef = resolveTargetEntity(game, message.target)
      const highlightIds = collectHighlightIds(targetRef)
      const labelHint = message.target.label ?? null

      // 1. Strict skill test card commit / uncommit (never matches Fast card plays)
      if (isSkillTestCommitChoice(game, message, targetRef, envelope)) {
        return makeBase({
          kind: resolvedTags(message).includes('SkillTestUncommitCard') ? 'uncommit' : 'commit',
          targetRef,
          highlightIds,
          labelHint: labelHint ?? 'SkillTestCommit',
        })
      }

      // 2. Card play in hand (Fast window play -> ReactionStack, non-window action/triggered play -> HandFan + ActionDock)
      if (
        targetRef?.inHand &&
        (envelope.isWindow || playsCard(resolvedTags(message)))
      ) {
        if (!envelope.isWindow) {
          return makeBase({
            kind: 'action',
            actionCategory: 'playCard',
            actions: ['Play'],
            targetRef,
            highlightIds,
            labelHint,
          })
        }
        return makeBase({
          kind: 'trigger',
          triggerKind: 'fast',
          actions: ['Play'],
          targetRef,
          highlightIds,
          labelHint,
        })
      }

      // 3. Hand card play during a player window
      if (targetRef?.inHand && envelope.isPlayerWindow) {
        return makeBase({
          kind: 'action',
          actionCategory: 'playCard',
          actions: ['Play'],
          targetRef,
          highlightIds,
          labelHint,
        })
      }

      // 3. Direct location move target during action window
      if (envelope.isPlayerWindow && targetRef?.kind === 'location' && targetRef.inPlay) {
        return makeBase({
          kind: 'action',
          actionCategory: 'move',
          actions: ['Move'],
          targetRef,
          highlightIds,
          isBasic: true,
          labelHint,
        })
      }

      // 4. Extend search deck placeholder (stays in focus stage search modal)
      if (message.target.tag === 'LabeledTarget' && message.target.label === 'extendSearchDeck') {
        return makeBase({
          kind: 'option',
          targetRef,
          highlightIds,
          labelHint: message.target.label,
        })
      }

      // 5. Dedicated targeting prompt (ALWAYS surfaces clickable target chips AND board highlight!)
      // Even if targetRef is null or ghost/off-board, targetPrompt renders a clickable chip so nothing is lost.
      if (!targetRef || targetRef.kind === 'unknown') {
        return makeBase({
          kind: 'fallback',
          targetRef,
          highlightIds,
          labelHint: labelHint ?? message.target.tag,
          isFallback: true,
          fallbackReason: `Unresolved TargetLabel: ${message.target.tag}`,
        })
      }

      return makeBase({
        kind: 'target',
        targetRef,
        highlightIds,
        labelHint,
      })
    }

    case MessageType.DONE:
      // Passing a timing window is the reaction dock's skip; elsewhere it is the question's own button.
      return makeBase({
        kind: envelope.isWindow && !envelope.isPlayerWindow ? 'skip' : 'option',
        labelHint: message.label,
        isSkipOrDone: true,
      })

    case MessageType.EFFECT_ACTION_BUTTON:
      return makeBase({
        kind: envelope.isPlayerWindow ? 'action' : 'option',
        actionCategory: envelope.isPlayerWindow ? 'cardAbility' : null,
        // The effect it runs, so a component can find its button by the effect's id.
        sourceRef: resolveEntityByTagAndId(game, 'EffectSource', message.effectId),
        labelHint: message.tooltip,
      })

    case MessageType.SCENARIO_LABEL:
      return makeBase({
        kind: envelope.isPlayerWindow ? 'action' : 'option',
        actionCategory: envelope.isPlayerWindow ? 'cardAbility' : null,
        sourceRef: resolveEntityByTagAndId(game, 'ScenarioSource', message.scenarioId),
        labelHint: message.label,
      })

    case MessageType.LABEL: {
      const finishesMulligan = resolvedTags(message).includes('FinishedWithMulligan')
      return makeBase({
        kind: 'option',
        isSkipOrDone: finishesMulligan,
        finishesMulligan,
        labelHint: message.label,
      })
    }

    case MessageType.INVALID_LABEL:
      return makeBase({
        kind: 'option',
        labelHint: message.label,
      })

    case MessageType.TOOLTIP_LABEL:
      return makeBase({
        kind: 'option',
        labelHint: message.label,
      })

    case MessageType.COST_LABEL:
      return makeBase({
        kind: 'option',
        labelHint: message.cost.tag,
      })

    case MessageType.INFO:
      return makeBase({
        kind: 'option',
        labelHint: message.flavor.title ?? null,
      })

    case MessageType.SKILL_LABEL:
      return makeBase({
        kind: 'option',
        labelHint: message.skillType,
      })

    case MessageType.SKILL_LABEL_WITH_LABEL:
      return makeBase({
        kind: 'option',
        labelHint: message.label,
      })

    case MessageType.CARD_LABEL:
      return makeBase({
        kind: 'option',
        targetRef: resolveEntityByTagAndId(game, 'CardCodeTarget', message.cardCode, message.cardCode),
        labelHint: message.cardCode,
      })

    case MessageType.CARD_PILE:
      return makeBase({
        kind: 'option',
        labelHint: `CardPile (${message.pile.length})`,
      })

    case MessageType.CHAOS_TOKEN_LABEL:
      return makeBase({
        kind: 'option',
        targetRef: resolveEntityByTagAndId(game, 'ChaosTokenFaceTarget', message.face),
        labelHint: message.face,
      })

    case MessageType.TOKEN_GROUP_CHOICE:
      return makeBase({
        kind: 'option',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'ChaosTokenGroupChoice',
      })

    case MessageType.PORTRAIT_LABEL: {
      const targetRef = resolveEntityByTagAndId(game, 'InvestigatorTarget', message.investigatorId)
      return makeBase({
        kind: 'option',
        targetRef,
        highlightIds: collectHighlightIds(targetRef),
        labelHint: message.investigatorId,
      })
    }

    case MessageType.KEY_LABEL:
      return makeBase({
        kind: 'target',
        // A chaos token used as a key shows its face; any other key its name.
        labelHint: message.key.tag === 'TokenKey' ? message.key.contents.face : message.key.tag,
      })

    case MessageType.GRID_LABEL:
      return makeBase({
        kind: 'target',
        labelHint: message.gridLabel,
      })

    case MessageType.CONNECTION_LABEL:
      return makeBase({
        kind: 'option',
        labelHint: message.connection,
      })

    case MessageType.TAROT_LABEL:
      return makeBase({
        kind: 'option',
        labelHint: message.tarotCard.arcana,
      })

    default: {
      const _exhaustive: never = message
      void _exhaustive
      return makeBase({
        kind: 'fallback',
        isFallback: true,
        fallbackReason: `Unknown Message.tag: ${(message as { tag?: string })?.tag ?? 'unknown'}`,
        labelHint: (message as { label?: string; tag?: string })?.label ?? (message as { tag?: string })?.tag ?? 'Choice',
      })
    }
  }
}

/** The surfaces that leave the board's cards pressable for their own choices: none asked, an action
 *  window, or a timing window (its window stands over a live board). */
export const isBoardSurface = (surface: Surface) => surface === 'idle' || surface === 'actions' || surface === 'triggers'

/* Whether the screen that owns a question draws its ability choices (kind 'action' or 'trigger')
 * itself, so that no card needs a button of its own to offer one: the action dock lists every
 * action by category and the reaction dock every trigger (actions), the trigger window every choice of
 * a timing window (triggers), the forced modal its forced triggers, the skill test screen its reactions and fast plays, and the choice screens every
 * choice as a row. A surface that answers false here must never be given one (protocolFixtures
 * test, corpus triage): a card's ability button would be its only way in. */
export function surfaceDrawsAbilities(surface: Surface, kind: 'action' | 'trigger'): boolean {
  switch (surface) {
    case 'actions':
    case 'triggers':
    case 'genericChoice':
    case 'structuredPicker':
    case 'cardReveal':
      return true
    case 'forcedTriggers':
    case 'skillTest':
      return kind === 'trigger'
    case 'idle':
    case 'damageAssignment':
    case 'dedicatedScreen':
    case 'agendaAct':
    case 'targetPrompt':
      return false
    default: {
      const _exhaustive: never = surface
      return _exhaustive
    }
  }
}

/** Every choice of these kinds, in backend order. */
export function choicesOf(hub: { allChoices: InterpretedChoice[] }, ...kinds: ChoiceKind[]): InterpretedChoice[] {
  return hub.allChoices.filter((c) => kinds.includes(c.kind))
}

/** Every choice this card or entity is part of, as its source or its target, in backend
 *  order: the buttons of the card view (a tap on touch) and of the hover overlay. `ids`
 *  are the entity's id and its card id; a choice matches on either side's id or card id. */
export function choicesForEntity(hub: { allChoices: InterpretedChoice[] }, ...ids: (string | null | undefined)[]): InterpretedChoice[] {
  const want = new Set(ids.filter((x): x is string => Boolean(x)))
  if (want.size === 0) return []
  const hits = (r: EntityRef | null) => r !== null && (want.has(r.id) || (r.cardId !== null && want.has(r.cardId)))
  return hub.allChoices.filter((c) => !c.isSkipOrDone && (hits(c.sourceRef) || hits(c.targetRef)))
}

/* Which surface owns a seat's question: the README's surface table, row by row. The
 * question's own tag decides first; past row 7 the backend asks a triggered action, a
 * target pick and a menu all as ChooseOne, so the kinds it holds (each read off a message
 * tag) tell them apart. */
function decideSurface(game: Game, envelope: QuestionEnvelope | null, choices: InterpretedChoice[]): Surface {
  // A seat with nothing to answer watches an open test, until it applies its results.
  const watching: Surface = game.skillTest && !skillTestResolving(game) ? 'skillTest' : 'idle'
  if (!envelope) return watching
  const has = (kind: ChoiceKind) => choices.some((c) => c.kind === kind)
  // Damage before anything else: never a stacked modal over the assignment.
  if (has('soak')) return 'damageAssignment'
  if (envelope.isDedicatedScreen) return 'dedicatedScreen'
  if (envelope.leafTag === QuestionType.READ || envelope.leafTag === QuestionType.CHOOSE_ONE_WIZARD) return 'cardReveal'
  if (envelope.isStructuredPicker) return 'structuredPicker'
  if (choices.length === 0) return watching
  // A question asked during a test that is not the test's own (a nested action, an act's
  // objective) falls through and is shown as it would be outside the test.
  if (game.skillTest && questionConcernsSkillTest(game, envelope)) return 'skillTest'
  const menu = has('option') || has('fallback')
  if (envelope.isPlayerWindow) return menu ? 'genericChoice' : 'actions'
  if (envelope.isWindow || has('trigger')) {
    if (menu) return 'genericChoice'
    if (has('target')) return 'targetPrompt'
    // Nothing to decide but which forced ability first (no skip, no reaction beside it):
    // a scene of its own, not the window that can be passed.
    return choices.every((c) => c.kind === 'trigger' && c.triggerKind === 'forced') ? 'forcedTriggers' : 'triggers'
  }
  const noOptionButDone = choices.every((c) => c.kind !== 'option' || c.isSkipOrDone)
  if (has('action') && noOptionButDone) return 'actions'
  if (has('target') && !has('fallback') && noOptionButDone) return 'targetPrompt'
  // The last mulligan step (no card left to redraw) stays on the same target bar.
  if (choices.length === 1 && choices[0].finishesMulligan) return 'targetPrompt'
  if (menu || has('target')) return 'genericChoice'
  // What is left is a window's skip, or the test's own buttons asked with no test to draw them.
  return has('skip') ? 'triggers' : 'genericChoice'
}

/** A seat's line in `seatQuestions`, read off that seat's own interpretation. */
function summarizeSeat(seat: SeatInterpretation, activePlayerId: string): SeatQuestionSummary {
  const hasTrigger = (kind: TriggerKind) => seat.allChoices.some((c) => c.kind === 'trigger' && c.triggerKind === kind)
  return {
    playerId: seat.playerId,
    investigatorId: seat.investigatorId,
    surface: seat.surface,
    // An amounts picker (the lead splitting a group clue cost) is answered by numbers, not an
    // index, yet the table waits on it all the same.
    choiceCount: seat.allChoices.length || (seat.surface === 'structuredPicker' ? 1 : 0),
    hasForced: hasTrigger('forced'),
    hasReaction: hasTrigger('reaction') || hasTrigger('constant'),
    hasFast: hasTrigger('fast'),
    isSkippable: seat.allChoices.some((c) => c.message.tag === MessageType.SKIP_TRIGGERS_BUTTON),
    isCurrentPlayer: seat.playerId === activePlayerId,
  }
}

/* Every backend index 0..N-1 gets exactly one interpreted choice with a kind; what fits
 * no other kind is a fallback, shown as a plain button rather than dropped. */
function buildConservationReport(rawChoices: IndexedChoice[], allChoices: InterpretedChoice[]): ChoiceConservationReport {
  const covered = new Set(allChoices.map((c) => c.index))
  const missingIndices = rawChoices.filter(({ index }) => !covered.has(index)).map(({ index }) => index)
  return {
    rawChoiceCount: rawChoices.length,
    interpretedCount: covered.size,
    missingIndices,
    fallbackIndices: choicesOf({ allChoices }, 'fallback').map((c) => c.index),
    conserved: missingIndices.length === 0 && covered.size === rawChoices.length,
  }
}

export type SeatInterpretation = Omit<ActionHubViewModel, 'seatQuestions' | 'agendaAct' | 'attackingEnemyIds'>

/** The enemy an attack source names, among a question's sources. */
function attackerOf(sources: readonly Source[]): string | null {
  const attack = sources.find((source) => source.tag === 'EnemyAttackSource')
  return attack && 'contents' in attack && typeof attack.contents === 'string' ? attack.contents : null
}

interface TableInterpretation {
  /** Every seat the backend asked something, in its question map's order. */
  asked: Map<string, SeatInterpretation>
  /** Seats asked nothing, read once each as they are looked up. */
  idle: Map<string, SeatInterpretation>
  attackingEnemyIds: string[]
}

/* Every seat read once per game state. The game object is the key: the store replaces it
 * on every update and never mutates it in place, so a new state is a new key. */
const tables = new WeakMap<Game, TableInterpretation>()

function interpretTable(game: Game): TableInterpretation {
  game = gameState(game)
  const key = toRaw(game)
  const cached = tables.get(key)
  if (cached) return cached
  const asked = new Map<string, SeatInterpretation>()
  for (const pid of Object.keys(game.question ?? {})) {
    if (game.question[pid]) asked.set(pid, interpretSeat(game, pid))
  }
  const table: TableInterpretation = {
    asked,
    idle: new Map(),
    attackingEnemyIds: [
      ...new Set([
        ...(game.enemyAttackTargets ?? []).map((target) => target.enemy),
        ...[...asked.values()].flatMap((seat) => seat.damageAssignment?.attackerId ?? []),
      ]),
    ],
  }
  tables.set(key, table)
  return table
}

/** One seat's own reading of its question, shared by every caller on the same game state. */
export function interpretSeatOf(game: Game, playerId: string): SeatInterpretation {
  const table = interpretTable(game)
  const seat = table.asked.get(playerId) ?? table.idle.get(playerId)
  if (seat) return seat
  const read = interpretSeat(game, playerId)
  table.idle.set(playerId, read)
  return read
}

/**
 * Total, exhaustive backend-protocol interpreter.
 * Transforms `(game, playerId)` into a complete `ActionHubViewModel`
 * guaranteeing the Choice Conservation Law (0..N-1 choices are never silently dropped).
 * Every seat's summary is that seat's own interpretation, so the two never disagree.
 */
export function interpretGameChoices(
  game: Game,
  playerId: string,
  /** Solo: every seat is this player's own, so another seat's advance is not shown read-only (they switch to it). */
  { solo = false }: { solo?: boolean } = {},
): ActionHubViewModel {
  const table = interpretTable(game)
  const own = interpretSeatOf(game, playerId)
  const agendaAct = agendaActSpotlight(game, playerId, table.asked, solo)
  return {
    ...own,
    surface: agendaAct ? 'agendaAct' : own.surface,
    agendaAct,
    seatQuestions: [...table.asked.values()].map((seat) => summarizeSeat(seat, playerId)),
    attackingEnemyIds: table.attackingEnemyIds,
  }
}

/** A choice about a hand (a mulligan) or a deck being searched: its seat's to see, not the table's. */
export const hiddenRef = (r: EntityRef | null) => r !== null && (r.inHand || (r.kind === 'card' && !r.inPlay))
export const pointsAtHidden = (choices: InterpretedChoice[]) =>
  choices.some((c) => hiddenRef(c.sourceRef) || hiddenRef(c.targetRef))

/* The agenda or act on the spotlight for `viewerId`, read off every seat's own question.
 * A seat asked to advance one (Agenda/Runner.hs AdvanceAgendaBy, Act/Runner.hs AdvanceAct)
 * presses it; every seat with nothing of its own to answer reads it. A card on its back
 * side is one mid-resolution (findResolvingAgendaAct), and the lead's plain choice prompt
 * meanwhile is its choice (What Have You Done?: the lead takes 2 horror, or each
 * investigator discards): the lead presses, the rest read. A skill test's own questions
 * stay on the test's screen (questionConcernsSkillTest), so never land here. */
function agendaActSpotlight(
  game: Game,
  viewerId: string,
  seats: Map<string, SeatInterpretation>,
  solo: boolean,
): AgendaActSpotlight | null {
  const own = findAgendaActAdvance(game, viewerId)
  if (own) return { card: own, resolver: viewerId, readOnly: false, choices: [], cards: [], prompt: null }
  const viewerAsked = (seats.get(viewerId)?.allChoices.length ?? 0) > 0
  for (const pid of seats.keys()) {
    const card = findAgendaActAdvance(game, pid)
    if (card) return viewerAsked || solo ? null : { card, resolver: pid, readOnly: true, choices: [], cards: [], prompt: null }
  }
  const lead = game.investigators[game.leadInvestigatorId]?.playerId
  const leadSeat = lead ? seats.get(lead) : undefined
  if (!lead || !leadSeat) return null
  if (viewerId !== lead && viewerAsked) return null
  if (!isGenericChoiceModalQuestion(game, lead, leadSeat)) return null
  if (pointsAtHidden(leadSeat.allChoices) || resolvesHiddenPeril(hiddenPerils(game, viewerId, solo), game, lead)) return null
  // While a resolution runs, every question it asks (a card to add to a deck, a record, a
  // choice) is the scenario's, not the act's: the act that pushed the resolution (The Gathering's
  // act 3, Spreading Flames' Blaze of Glory) stays on its back side in the state until the end.
  if (game.scenario?.inResolution) return null
  const card = findResolvingAgendaAct(game)
  if (!card) return null
  // The question's own words and cards go with it: the back side asks about a card (Dr. Henry
  // Armitage to add to a deck) that the spotlight must show, as the generic screen would.
  const label = leadSeat.envelope?.labels[0]
  return {
    card,
    resolver: lead,
    readOnly: viewerId !== lead,
    choices: leadSeat.allChoices,
    cards: leadSeat.envelope?.promptCards ?? [],
    prompt: label && label !== '@none' ? label : null,
  }
}

function interpretSeat(game: Game, playerId: string): SeatInterpretation {
  const investigatorId = findInvestigatorIdForPlayer(game, playerId)
  const rawQuestion = game.question?.[playerId] ?? null
  const envelope = rawQuestion ? unwrapQuestion(rawQuestion) : null
  const allChoices = envelope ? envelope.indexedChoices.map((indexed) => classifySingleChoice(game, indexed, envelope)) : []
  const surface = decideSurface(game, envelope, allChoices)

  // The numbers left to assign; a question without them (a soak offered alone) assigns 0.
  const tokens = surface === 'damageAssignment' ? damageAssignmentTokens(game, playerId) ?? { damage: 0, horror: 0 } : null
  const damageAssignment: DamageAssignmentSummary | null = tokens
    ? { ...tokens, attackerId: attackerOf(envelope?.sources ?? []) }
    : null

  // The source the question names; failing that, the enemy whose attack is being resolved.
  const namedSource = envelope?.sources[0] ? resolveSourceEntity(game, envelope.sources[0]) : null
  const attacker = game.enemyAttackTargets?.[0]?.enemy
  // A search's picks name no source; the searching investigator's open search does (Backpack).
  const searchSource = investigatorId ? game.investigators?.[investigatorId]?.searchSource : null
  const searching = searchSource ? resolveSourceEntity(game, searchSource, null) : null
  const promptSourceRef =
    (namedSource?.kind !== 'unknown' ? namedSource : null) ??
    (attacker && game.enemies?.[attacker] ? resolveEntityByTagAndId(game, 'EnemyTarget', attacker) : null) ??
    (searching?.kind !== 'unknown' ? searching : null) ??
    namedSource

  return {
    playerId,
    investigatorId,
    envelope,
    surface,
    promptTitle: envelope?.labels[0] ?? envelope?.tooltips[0] ?? null,
    promptSourceRef,
    allChoices,
    damageAssignment,
    conservation: buildConservationReport(envelope?.indexedChoices ?? [], allChoices),
  }
}

/* The reaction dock's groups, shared by the dock and the skill test screen. Only one skip
 * button: a second skip (Done beside Skip Triggers) is still a choice, listed with the rest.
 * A window with no skip is an action window (your turn, End Turn beside it): there a muted card
 * (🔕) is left out of the list, still offered on its own card; a window with a skip is passed
 * for it instead (mutedSkip). */
export function reactionStackOf(hub: { allChoices: InterpretedChoice[] }, muted: Set<string> = new Set()): ReactionStackBuckets {
  const [skipChoice = null, ...otherSkips] = choicesOf(hub, 'skip')
  const triggers = choicesOf(hub, 'trigger').filter((c) => skipChoice || !muted.has(muteCardCode(c) ?? ''))
  const byTrigger = (kind: TriggerKind) => triggers.filter((c) => c.triggerKind === kind)
  return {
    forced: byTrigger('forced'),
    reactions: [...byTrigger('reaction'), ...byTrigger('constant')],
    fasts: byTrigger('fast'),
    objectives: byTrigger('objective'),
    other: [...triggers.filter((c) => c.triggerKind === 'other' || c.triggerKind === null), ...otherSkips],
    skipChoice,
    windowTags: [...new Set(triggers.flatMap((c) => c.windowTags))],
  }
}

/** What a stack offers, as the header's key under `hud.dock` (the dock, the trigger window, the
 *  skill test screen): never the engine's window names (AGENTS.md, Screen rules: text choices). */
export function stackHeaderKey(stack: ReactionStackBuckets): string {
  if (stack.forced.length > 0) return 'hud.dock.forcedHeader'
  if (stack.reactions.length > 0) return 'hud.dock.reactionHeader'
  if (stack.objectives.length > 0) return 'hud.dock.objectiveHeader'
  if (stack.fasts.length > 0) return 'hud.dock.fastHeader'
  return 'hud.dock.timingHeader'
}

/** A trigger row's badge, as its key under `hud.dock`. */
export function triggerBadgeKey(choice: InterpretedChoice): string {
  const kind = choice.triggerKind
  return `hud.dock.${kind === null || kind === 'other' ? 'trigger' : kind}Badge`
}

/** What this seat has to answer before anything else on the board does something, as the key of
 *  the line a press elsewhere shows (PressHint.vue); null when nothing of its own holds it: no
 *  question, or an action window, where the board itself is the answer. */
export function answerFirstKey(hub: SeatInterpretation): string | null {
  if (!hub.envelope || hub.envelope.isPlayerWindow) return null
  switch (hub.surface) {
    case 'idle':
    case 'dedicatedScreen':
      return null
    case 'triggers':
      return hub.allChoices.some((c) => c.triggerKind === 'reaction' || c.triggerKind === 'constant') ? 'hud.answerFirst.reaction' : 'hud.answerFirst.trigger'
    case 'forcedTriggers':
      return 'hud.answerFirst.forced'
    case 'actions':
    case 'targetPrompt':
      return 'hud.answerFirst.target'
    case 'damageAssignment':
      return 'hud.answerFirst.damage'
    case 'skillTest':
      return 'hud.answerFirst.skillTest'
    case 'cardReveal':
    case 'structuredPicker':
    case 'agendaAct':
    case 'genericChoice':
      return 'hud.answerFirst.choice'
    default: {
      const _exhaustive: never = hub.surface
      return _exhaustive
    }
  }
}

/* Muting (🔕): a seat's "don't ask me about this card". The list is kept in the backend as a
 * card option of the frontend's own (`uiMuted`, written with SetCardOption): the engine stores
 * any key but only ever reads the options a card declares, so it filters nothing and every
 * device and reload reads the same list. Passing is the frontend's alone, the same for a hand
 * card and a card in play: a window offering nothing but muted cards is answered with its own
 * skip (Game.vue), and an undo brings it back to be answered by hand.
 * (The engine's own cardSilenced, which drops in-play abilities before asking, is still read as
 * muted, for games muted before this; it is not written any more, since a window it drops is
 * one no undo can bring back.) */
export const MUTE_OPTION = 'uiMuted'
/** The one situation a muted card is passed in, when it is muted in only one: 'test' (a skill
 *  test is open, game.skillTest) or 'outside'. Unset: both, as every mute set before there was a
 *  choice. (`uiMutedInTestsOnly`, written for a day before this, reads as 'test'.) */
export const MUTE_SCOPE_OPTION = 'uiMuteScope'
export type MuteSituation = 'test' | 'outside'
export type MuteScopes = Record<MuteSituation, boolean>

/** The situation a seat's windows are asked in now. */
export const muteSituation = (game: Pick<Game, 'skillTest'>): MuteSituation => (game.skillTest ? 'test' : 'outside')

/** Where one card of this seat is muted. */
export function muteScopes(game: Game, playerId: string, cardCode: string): MuteScopes {
  const inv = Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId)
  const s = inv?.settings?.perCardSettings?.[cardCode]
  const options = s?.cardOptions ?? {}
  const muted = options[MUTE_OPTION] === true || !!s?.cardSilenced
  const only = MUTE_SCOPE_OPTION in options ? options[MUTE_SCOPE_OPTION] : options.uiMutedInTestsOnly === true ? 'test' : ''
  return { test: muted && only !== 'outside', outside: muted && only !== 'test' }
}

/** The card codes this seat has muted. */
export function mutedCardCodes(game: Game, playerId: string): Set<string> {
  const inv = Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId)
  const settings = inv?.settings?.perCardSettings ?? {}
  return new Set(
    Object.keys(settings).filter((code) => settings[code]?.cardOptions?.[MUTE_OPTION] === true || settings[code]?.cardSilenced),
  )
}

/** The muted cards this seat's windows pass right now: those muted in the situation it is in. */
export function passedCardCodes(game: Game, playerId: string): Set<string> {
  const now = muteSituation(game)
  return new Set([...mutedCardCodes(game, playerId)].filter((code) => muteScopes(game, playerId, code)[now]))
}

/** The card a trigger can be muted by: an ability's own card, or the hand card a fast play puts
 *  down. Forced abilities and objectives are never optional, so they have none. */
export function muteCardCode(choice: InterpretedChoice): string | null {
  if (choice.kind !== 'trigger') return null
  if (choice.triggerKind !== 'reaction' && choice.triggerKind !== 'constant' && choice.triggerKind !== 'fast') return null
  return (choice.ability ? choice.sourceRef : choice.targetRef)?.cardCode ?? null
}

/** The skip to send when everything else the seat is offered is a muted card; null when the seat
 *  has something to decide. */
export function mutedSkip(hub: { allChoices: InterpretedChoice[] }, muted: Set<string>): InterpretedChoice | null {
  const [skip, ...otherSkips] = choicesOf(hub, 'skip')
  if (!skip || otherSkips.length > 0) return null
  const rest = hub.allChoices.filter((c) => c !== skip)
  if (rest.length === 0) return null
  return rest.every((c) => {
    const code = muteCardCode(c)
    return code !== null && muted.has(code)
  })
    ? skip
    : null
}

/** Cards found by a search lie face up, and the question is about them: it names one of them, or
 *  extends the search, or names no card at all (a search with nothing to pick, only its 완료).
 *  A search stays open while what it played resolves (For my next trick... then Dexter Drake's
 *  reaction, asking a card in hand): a question naming only other cards is not the search's. */
export function hasSearchedCards(game: Game, playerId: string): boolean {
  const inv = Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId)
  const found = [
    ...Object.values(inv?.foundCards ?? {}),
    ...Object.values(game.scenario?.foundCards ?? {}),
    ...Object.values(game.foundCards ?? {}),
  ].flat()
  if (found.length === 0) return false
  const choices = interpretSeatOf(game, playerId).allChoices
  if (choices.some((c) => c.labelHint === 'extendSearchDeck')) return true
  const named = choices.flatMap((c) => [c.targetRef, c.sourceRef]).flatMap((ref) => (ref ? [ref.id, ref.cardId] : []))
  if (named.length === 0) return true
  const foundIds = new Set(found.map((card) => toCardContents(card).id))
  return named.some((id) => id != null && foundIds.has(id))
}

function hasNonPendingFocusedCards(game: Game, playerId: string): boolean {
  if (!game.focusedCards || game.focusedCards.length === 0) return false
  if (hasSearchedCards(game, playerId)) return false
  const drawnIds = new Set(pendingDraws(game, playerId).map(({ card }) => toCardContents(card).id))
  return game.focusedCards.some((card) => !drawnIds.has(toCardContents(card).id))
}

function hasCollectionWrapper(rawQuestion: unknown): boolean {
  let q = rawQuestion as { tag?: string; label?: string; question?: unknown } | null | undefined
  let depth = 0
  while (q && typeof q === 'object' && depth < 10) {
    if (q.tag === 'ChooseFromCollection' || q.label === '$questionFilter.collectionTitle') return true
    q = q.question as typeof q
    depth++
  }
  return false
}

/**
 * Single source of truth shared between GenericChoiceModal.vue, ChoiceModal.vue,
 * and TargetPromptBar.vue so generic choice prompts are rendered by exactly one
 * surface while specialized legacy modals (story spotlight, deck search, focused
 * cards, chaos bag token choice, collection search, put-back-in-any-order,
 * structured pickers, ghost abilities) remain untouched.
 */
export function isGenericChoiceModalQuestion(
  game: Game,
  playerId: string,
  existingHub?: SeatInterpretation,
): boolean {
  const rawQuestion = game.question?.[playerId]
  if (!rawQuestion) return false
  const hub = existingHub ?? interpretSeatOf(game, playerId)
  if (hub.surface !== 'genericChoice') return false
  if (!hub.envelope) return false
  const options = choicesOf(hub, 'option')
  if (options.length === 0 && choicesOf(hub, 'fallback').length === 0) return false
  // Targets on the map with a button or two beside them: the map is where they are picked.
  if (targetsOnMap(game, hub)) return false

  // Skill test, damage, dedicated screens, pickers and reads have their own surfaces;
  // what is left here defers to the specialized legacy modals.
  if (isCollectionSearch(game, playerId)) return false
  if (hasCollectionWrapper(rawQuestion)) return false
  if (findStoryCardRead(game, playerId) || findStoryCardChoiceRead(game, playerId)) return false
  if (putBackInAnyOrderPicks(game, playerId) !== null) return false
  if (hasSearchedCards(game, playerId)) return false
  if (hasNonPendingFocusedCards(game, playerId)) return false
  if ((game.focusedChaosTokens?.length ?? 0) > 0) return false
  if ((game.scenario?.chaosBag?.choice ?? null) !== null) return false

  for (const item of options) {
    const msg = item.message
    if (msg.tag === MessageType.TOKEN_GROUP_CHOICE || msg.tag === MessageType.CARD_PILE) {
      return false
    }
    if (msg.tag === MessageType.ABILITY_LABEL && abilityNeedsGhostModal(game, msg)) {
      return false
    }
    if (msg.tag === MessageType.CARD_LABEL) {
      if (msg.flippable) return false
    }
  }

  return true
}

/** A triggered action that is not the turn's player window (Ursula Downs' "take an investigate
 *  action", in or out of a test): its choices are offered as one-click chips on the target bar. */
export function isTriggeredActionPrompt(hub: SeatInterpretation): boolean {
  return (
    hub.surface === 'actions' &&
    hub.envelope !== null &&
    !hub.envelope.isPlayerWindow
  )
}

/**
 * Whether TargetPromptBar owns this seat's question: a target prompt, or a triggered action
 * (see isTriggeredActionPrompt). ChoiceModal steps aside exactly when this holds, so the two
 * never show the same question. Focused/searched cards and chaos-token picks stay ChoiceModal's.
 */
export function isTargetPromptHandledByHud(
  game: Game,
  playerId: string,
  existingHub?: SeatInterpretation,
): boolean {
  if (!game.question?.[playerId]) return false
  const hub = existingHub ?? interpretSeatOf(game, playerId)
  if (hasSearchedCards(game, playerId) || hasNonPendingFocusedCards(game, playerId)) return false
  if ((game.focusedChaosTokens?.length ?? 0) > 0) return false
  if ((game.scenario?.chaosBag?.choice ?? null) !== null) return false
  const hasDone = hub.allChoices.some((c) => c.kind === 'option' && c.isSkipOrDone)
  if (isTriggeredActionPrompt(hub)) {
    return hasDone || choicesOf(hub, 'target', 'fallback', 'action').length > 0
  }
  if (targetsOnMap(game, hub)) return true
  return hub.surface === 'targetPrompt' && (hasDone || choicesOf(hub, 'target').length > 0)
}

/** What lies face up on the table while this seat is asked: chaos tokens just revealed (or a bag
 *  still being resolved), or cards shown or searched. A question about it is asked beside it, on one
 *  screen: what happened first, what may answer it under it. */
export function faceUp(game: Game, playerId: string): 'tokens' | 'cards' | null {
  if ((game.focusedChaosTokens?.length ?? 0) > 0 || (game.scenario?.chaosBag?.choice ?? null) !== null) return 'tokens'
  return hasSearchedCards(game, playerId) || hasNonPendingFocusedCards(game, playerId) ? 'cards' : null
}

/** The one screen that draws a seat's question. */
export type QuestionScreen =
  | 'none' // nothing to answer
  | 'board' // the board itself and its docks (an action window)
  | 'skillTest' // SkillTestFocusModal
  | 'damageAssignment' // DamageSoakModal
  | 'dedicatedScreen' // deck and campaign setup
  | 'agendaAct' // AgendaActAdvanceSpotlight
  | 'genericChoice' // GenericChoiceModal
  | 'targetPrompt' // TargetPromptBar
  | 'triggers' // TriggerFocusModal, with what lies face up in it
  | 'pile' // the discard pile's or the deck's own list (Draw.vue)
  | 'choiceWindow' // ChoiceModal

/** Which screen draws a seat's question: asked here by every one of them, so that two never draw
 *  the same question and none is left undrawn. */
export function questionScreen(
  game: Game,
  playerId: string,
  hub: SeatInterpretation = interpretSeatOf(game, playerId),
): QuestionScreen {
  if (!game.question?.[playerId]) return 'none'
  switch (hub.surface) {
    case 'idle':
      return 'none'
    case 'skillTest':
    case 'damageAssignment':
    case 'dedicatedScreen':
    case 'agendaAct':
      return hub.surface
    case 'triggers':
      return pileOwnsTriggers(game, playerId) ? 'pile' : 'triggers'
    case 'forcedTriggers':
      return 'triggers'
    case 'genericChoice':
      if (isGenericChoiceModalQuestion(game, playerId, hub)) return 'genericChoice'
      return isTargetPromptHandledByHud(game, playerId, hub) ? 'targetPrompt' : 'choiceWindow'
    case 'targetPrompt':
      return isTargetPromptHandledByHud(game, playerId, hub) ? 'targetPrompt' : 'choiceWindow'
    case 'actions':
      if (!isTriggeredActionPrompt(hub)) return 'board'
      return isTargetPromptHandledByHud(game, playerId, hub) ? 'targetPrompt' : 'choiceWindow'
    case 'cardReveal':
    case 'structuredPicker':
      return 'choiceWindow'
    default: {
      const _exhaustive: never = hub.surface
      return _exhaustive
    }
  }
}

/** A pile every choice is about opens its own list, skip included (pileChoice.ts). */
function pileOwnsTriggers(game: Game, playerId: string): boolean {
  const investigator = Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId)
  if (!investigator) return false
  const choices = gameChoices(game, playerId)
  return discardOwnsChoices(game, investigator, choices) || deckTopOwnsChoices(investigator, choices)
}

/**
 * Whether a question's targets are picked on the map: every target is one the map draws
 * (a location, or an enemy at one), with at most the done/skip or plain labelled buttons
 * beside them (the hunters' order comes with "handle all automatically"). Then the map is
 * where the player picks: its other cards dim and the bar at its top asks and holds the
 * buttons. A target drawn anywhere else (the HUD, a deck) or a card the question shows
 * keeps the list in front. Read off state alone, so a reload gives the same screen.
 */
export function targetsOnMap(game: Game, hub: SeatInterpretation): boolean {
  if (hub.surface !== 'targetPrompt' && hub.surface !== 'genericChoice') return false
  const targets = choicesOf(hub, 'target')
  if (targets.length === 0) return false
  if ((hub.envelope?.promptCards ?? []).length > 0) return false
  if (hub.allChoices.some((c) => c.kind !== 'target' && !(c.kind === 'option' && (c.isSkipOrDone || c.message.tag === MessageType.LABEL)))) return false
  return targets.every((c) => c.targetRef !== null && drawnOnMap(game, c.targetRef))
}

function drawnOnMap(game: Game, ref: EntityRef): boolean {
  switch (ref.kind) {
    case 'location':
      return Boolean(game.locations?.[ref.id])
    case 'enemy': {
      // Location.vue's enemy row: at a location, not itself standing as one.
      const enemy = game.enemies?.[ref.id]
      return enemy?.placement.tag === 'AtLocation' && !enemy.asSelfLocation
    }
    case 'investigator':
    case 'asset':
    case 'event':
    case 'skill':
    case 'treachery':
    case 'act':
    case 'agenda':
    case 'story':
    case 'scarletKey':
    case 'concealed':
    case 'card':
    case 'chaosToken':
    case 'tarot':
    case 'scenario':
    case 'unknown':
      return false
    default: {
      const unhandled: never = ref.kind
      return unhandled
    }
  }
}
