import { abilityNeedsGhostModal } from '@/arkham/ghostAbility'
import { isCollectionSearch } from '@/arkham/collectionSearch'
import { pendingDraws } from '@/arkham/pendingDraws'
import { putBackInAnyOrderPicks } from '@/arkham/putBackInAnyOrder'
import { storyCardChoiceRead as findStoryCardChoiceRead, storyCardRead as findStoryCardRead } from '@/arkham/storyCardRead'
import type { Ability, AbilityType } from '@/arkham/types/Ability'
import { actionsToList, type Action } from '@/arkham/types/Action'
import { toCardContents } from '@/arkham/types/Card'
import { damageAssignmentTokens, type Game } from '@/arkham/types/Game'
import { MessageType, type AbilityLabel, type Component, type TargetLabel } from '@/arkham/types/Message'
import { QuestionType } from '@/arkham/types/Question'
import { proxyOriginId } from '@/arkham/types/Source'
import {
  extractWindowTags,
  findInvestigatorIdForPlayer,
  resolveEntityByTagAndId,
  resolveSourceEntity,
  resolveTargetEntity,
  unwrapQuestion,
} from './protocolEnvelope'
import type {
  ActionCategory,
  ActionDockBuckets,
  ActionHubViewModel,
  ChoiceConservationReport,
  DamageAssignmentSummary,
  EntityRef,
  FocusMode,
  IndexedChoice,
  InterpretedChoice,
  PresentationSlot,
  QuestionEnvelope,
  ReactionStackBuckets,
  SeatQuestionSummary,
  WindowKind,
} from './types'

function emptyActionDock(): ActionDockBuckets {
  return {
    investigate: [],
    move: [],
    fight: [],
    evade: [],
    engage: [],
    parley: [],
    explore: [],
    resign: [],
    draw: [],
    resource: [],
    playCard: [],
    cardAbility: [],
    endTurn: null,
  }
}

function emptyReactionStack(): ReactionStackBuckets {
  return {
    forced: [],
    reactions: [],
    fasts: [],
    objectives: [],
    other: [],
    skipChoice: null,
    windowTags: [],
  }
}

function unwrapAbilityType(type: AbilityType): {
  leafType: AbilityType
  isObjective: boolean
  isDelayed: boolean
} {
  let current: AbilityType = type
  let isObjective = false
  let isDelayed = false
  let guard = 0
  while (guard < 6) {
    guard++
    if (current.tag === 'Objective') {
      isObjective = true
      current = current.abilityType
      continue
    }
    if (current.tag === 'DelayedAbility') {
      isDelayed = true
      current = current.abilityType
      continue
    }
    break
  }
  return { leafType: current, isObjective, isDelayed }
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

function hasDamageAssignmentChoices(
  game: Game,
  playerId: string,
  indexedChoices: IndexedChoice[],
): { damage: number; horror: number } | null {
  const parsed = damageAssignmentTokens(game, playerId)
  if (parsed) return parsed

  const hasSoakComponent = indexedChoices.some(
    ({ message }) =>
      (message.tag === MessageType.COMPONENT_LABEL ||
        message.tag === MessageType.AUXILIARY_COMPONENT_LABEL) &&
      isDamageOrHorrorComponent(message.component),
  )
  if (!hasSoakComponent) return null
  return { damage: 0, horror: 0 }
}

function targetMessagesContainTag(choice: TargetLabel, tag: string): boolean {
  if (!Array.isArray(choice.messages)) return false
  return choice.messages.some(
    (m) => typeof m === 'object' && m !== null && (m as { tag?: unknown }).tag === tag,
  )
}

function targetMessagesContainPrefix(choice: TargetLabel, prefix: string): boolean {
  if (!Array.isArray(choice.messages)) return false
  return choice.messages.some(
    (m) =>
      typeof m === 'object' &&
      m !== null &&
      typeof (m as { tag?: unknown }).tag === 'string' &&
      ((m as { tag: string }).tag).startsWith(prefix),
  )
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

/* Whether a question asked while a skill test is open is the test's own: its controls
 * (draw, apply), a commit, or an ability at one of SKILL_TEST_WINDOWS. Anything else --
 * an act's choice, a card's labels, a target, a reaction to something else -- is not,
 * and is shown as it would be outside a test. Read off the question alone. */
export function questionConcernsSkillTest(game: Game, envelope: QuestionEnvelope | null): boolean {
  if (!game.skillTest || !envelope) return false
  // Ordering what a result sets off is the test's own last step.
  if (envelope.labels.includes('$label.chooseAfterSkillTestEffect')) return true
  // An ability names the timing point it was offered at; older fixtures spell it `tag`.
  const windowsOf = (m: { windows?: unknown[] }) =>
    (m.windows ?? []).map((w) => (w as { windowType?: { tag?: string }; tag?: string })?.windowType?.tag ?? (w as { tag?: string })?.tag)
  let triggeredElsewhere = false
  const about = envelope.indexedChoices.some(({ message }) => {
    const raw = (message as { messages?: { tag?: string }[] }).messages
    if (raw?.some((m) => m?.tag === 'SkillTestResultOptions')) return true
    switch (message.tag) {
      case MessageType.START_SKILL_TEST_BUTTON:
      case MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON:
        return true
      case MessageType.TARGET_LABEL: {
        // A commit -- every seat's, at the commit step a card named is a card to commit
        // unless it is being played -- or paying for an ability used in the test.
        const committing =
          game.skillTest?.step === 'CommitCardsFromHandToSkillTestStep' &&
          message.target.tag === 'CardIdTarget' &&
          !raw?.some((m) => m?.tag?.startsWith('InitiatePlayCard') || m?.tag === 'PlayCard')
        return committing || isSkillTestCommitChoice(game, message, null, envelope) || !!raw?.some((m) => m?.tag === 'PayCost')
      }
      case MessageType.ABILITY_LABEL: {
        const tags = windowsOf(message)
        if (tags.some((tag) => tag && SKILL_TEST_WINDOWS.has(tag))) return true
        if (tags.length > 0) triggeredElsewhere = true
        return false
      }
      default:
        return false
    }
  })
  if (about) return true
  // A player window during a test is the test's fast window (a fast card played into it,
  // skip) -- unless an ability in it answers some other event, as an act's objective does.
  return envelope.isWindow && !triggeredElsewhere
}

function isSkillTestCommitChoice(
  game: Game,
  choice: TargetLabel,
  targetRef: EntityRef | null,
  envelope: QuestionEnvelope,
): boolean {
  if (!game.skillTest) return false
  if (
    targetMessagesContainTag(choice, 'SkillTestCommitCard') ||
    targetMessagesContainTag(choice, 'SkillTestUncommitCard')
  ) {
    return true
  }
  // Never misclassify Fast card plays (e.g. InitiatePlayCardWithWindows in FastPlayerWindow) as skill test commits.
  if (targetMessagesContainPrefix(choice, 'InitiatePlayCard') || targetMessagesContainTag(choice, 'PlayCard')) {
    return false
  }
  if (envelope.isWindow) return false
  if (game.skillTest.step === 'CommitCardsFromHandToSkillTestStep' && targetRef?.inHand) {
    return true
  }
  return false
}

/** Shared predicate so DamageSoakModal and ChoiceModal always agree 100%. */
export function isDamageAssignmentQuestion(game: Game, playerId: string): boolean {
  const rawQuestion = game.question?.[playerId]
  if (!rawQuestion) return false
  const envelope = unwrapQuestion(rawQuestion)
  return hasDamageAssignmentChoices(game, playerId, envelope.indexedChoices) !== null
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
    secondarySlots: [] as PresentationSlot[],
    actions: [] as Action[],
    ability,
    abilityType: ability.type,
    sourceRef,
    targetRef,
    highlightIds,
    windowTags,
    windows: message.windows ?? [],
    labelHint,
    isBasic: Boolean(ability.basic),
    isSkipOrDone: false,
    isFallback: false,
    fallbackReason: null,
  }

  if (isObjective) {
    return {
      ...base,
      primarySlot: 'reactionStack',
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
        primarySlot: 'actionDock',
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
        primarySlot: 'actionDock',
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
        primarySlot: 'reactionStack',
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
        primarySlot: 'reactionStack',
        actionCategory: null,
        triggerKind: 'reaction',
        labelHint:
          labelHint ??
          ('label' in leafType && typeof leafType.label === 'string' ? leafType.label : null),
      }
    }

    case 'FastAbility': {
      return {
        ...base,
        primarySlot: 'reactionStack',
        actionCategory: null,
        triggerKind: 'fast',
      }
    }

    case 'AbilityEffect': {
      if (envelope.isPlayerWindow) {
        return {
          ...base,
          primarySlot: 'actionDock',
          actionCategory: 'cardAbility',
          triggerKind: null,
        }
      }
      return {
        ...base,
        primarySlot: 'reactionStack',
        actionCategory: null,
        triggerKind: 'other',
      }
    }

    case 'Objective':
    case 'DelayedAbility':
    case 'ConstantAbility': {
      return {
        ...base,
        primarySlot: 'reactionStack',
        actionCategory: null,
        triggerKind: isObjective ? 'objective' : 'other',
      }
    }

    default: {
      const _exhaustive: never = leafType
      void _exhaustive
      return {
        ...base,
        primarySlot: 'fallback',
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
  isDamageAssignment: boolean,
): InterpretedChoice {
  const { index, message } = indexed
  const makeBase = (
    overrides: Partial<InterpretedChoice> & { primarySlot: PresentationSlot },
  ): InterpretedChoice => ({
    index,
    message,
    secondarySlots: [],
    actionCategory: null,
    triggerKind: null,
    actions: [],
    ability: null,
    abilityType: null,
    sourceRef: null,
    targetRef: null,
    highlightIds: [],
    windowTags: [],
    windows: [],
    labelHint: null,
    isBasic: false,
    isSkipOrDone: false,
    isFallback: false,
    fallbackReason: null,
    ...overrides,
  })

  switch (message.tag) {
    case MessageType.END_TURN_BUTTON:
      return makeBase({
        primarySlot: 'actionDock',
        actionCategory: 'endTurn',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'End Turn',
      })

    case MessageType.SKIP_TRIGGERS_BUTTON:
      return makeBase({
        primarySlot: 'reactionStack',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'Skip Triggers',
        isSkipOrDone: true,
      })

    case MessageType.START_SKILL_TEST_BUTTON:
      return makeBase({
        primarySlot: 'focusStage',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'Start Skill Test',
      })

    case MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: 'Apply Skill Test Results',
      })

    case MessageType.FIGHT_LABEL:
    case MessageType.FIGHT_LABEL_WITH_SKILL: {
      const targetRef = resolveEntityByTagAndId(game, 'EnemyTarget', message.enemyId)
      const isActionSubTarget =
        !envelope.isPlayerWindow &&
        (game.inAction ||
          !envelope.indexedChoices.some((c) => c.message.tag === MessageType.END_TURN_BUTTON))
      const sourceRef =
        isActionSubTarget && envelope.sources[0]
          ? resolveSourceEntity(game, envelope.sources[0], null)
          : null
      return makeBase({
        primarySlot: isActionSubTarget ? 'targetPrompt' : 'actionDock',
        actionCategory: 'fight',
        actions: ['Fight'],
        sourceRef,
        targetRef,
        highlightIds: collectHighlightIds(targetRef),
        isBasic: !isActionSubTarget,
        labelHint: 'Fight',
      })
    }

    case MessageType.EVADE_LABEL:
    case MessageType.EVADE_LABEL_WITH_SKILL: {
      const targetRef = resolveEntityByTagAndId(game, 'EnemyTarget', message.enemyId)
      const isActionSubTarget =
        !envelope.isPlayerWindow &&
        (game.inAction ||
          !envelope.indexedChoices.some((c) => c.message.tag === MessageType.END_TURN_BUTTON))
      const sourceRef =
        isActionSubTarget && envelope.sources[0]
          ? resolveSourceEntity(game, envelope.sources[0], null)
          : null
      return makeBase({
        primarySlot: isActionSubTarget ? 'targetPrompt' : 'actionDock',
        actionCategory: 'evade',
        actions: ['Evade'],
        sourceRef,
        targetRef,
        highlightIds: collectHighlightIds(targetRef),
        isBasic: !isActionSubTarget,
        labelHint: 'Evade',
      })
    }

    case MessageType.ENGAGE_LABEL: {
      const targetRef = resolveEntityByTagAndId(game, 'EnemyTarget', message.enemyId)
      const isActionSubTarget =
        !envelope.isPlayerWindow &&
        (game.inAction ||
          !envelope.indexedChoices.some((c) => c.message.tag === MessageType.END_TURN_BUTTON))
      const sourceRef =
        isActionSubTarget && envelope.sources[0]
          ? resolveSourceEntity(game, envelope.sources[0], null)
          : null
      return makeBase({
        primarySlot: isActionSubTarget ? 'targetPrompt' : 'actionDock',
        actionCategory: 'engage',
        actions: ['Engage'],
        sourceRef,
        targetRef,
        highlightIds: collectHighlightIds(targetRef),
        isBasic: !isActionSubTarget,
        labelHint: 'Engage',
      })
    }

    case MessageType.COMPONENT_LABEL:
    case MessageType.AUXILIARY_COMPONENT_LABEL: {
      const targetRef = resolveComponentEntity(game, message.component)
      const highlightIds = collectHighlightIds(targetRef)

      if (isDamageOrHorrorComponent(message.component)) {
        return makeBase({
          primarySlot: 'focusStage',
          targetRef,
          highlightIds,
          labelHint:
            message.component.tag === 'InvestigatorComponent' ||
            message.component.tag === 'AssetComponent'
              ? message.component.tokenType
              : null,
        })
      }

      if (message.component.tag === 'InvestigatorDeckComponent') {
        return makeBase({
          primarySlot: 'actionDock',
          actionCategory: 'draw',
          actions: ['Draw'],
          targetRef,
          highlightIds,
          isBasic: true,
          labelHint: 'Draw',
        })
      }

      if (
        message.component.tag === 'InvestigatorComponent' &&
        message.component.tokenType === 'ResourceToken' &&
        envelope.isPlayerWindow
      ) {
        return makeBase({
          primarySlot: 'actionDock',
          actionCategory: 'resource',
          actions: ['Resource'],
          targetRef,
          highlightIds,
          isBasic: true,
          labelHint: 'Take Resource',
        })
      }

      // Non-standard component choice (e.g. ClueToken / DoomToken / Asset resource click)
      return makeBase({
        primarySlot: envelope.isPlayerWindow ? 'actionDock' : 'targetPrompt',
        actionCategory: envelope.isPlayerWindow ? 'cardAbility' : null,
        targetRef,
        highlightIds,
        labelHint: message.component.tokenType,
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
          primarySlot: 'handFan',
          secondarySlots: ['focusStage'],
          targetRef,
          highlightIds,
          labelHint: labelHint ?? 'SkillTestCommit',
        })
      }

      // 2. Card play in hand (Fast window play -> ReactionStack, non-window action/triggered play -> HandFan + ActionDock)
      if (
        targetRef?.inHand &&
        (envelope.isWindow ||
          targetMessagesContainPrefix(message, 'InitiatePlayCard') ||
          targetMessagesContainTag(message, 'PlayCard'))
      ) {
        if (!envelope.isWindow) {
          return makeBase({
            primarySlot: 'handFan',
            secondarySlots: ['actionDock'],
            actionCategory: 'playCard',
            actions: ['Play'],
            targetRef,
            highlightIds,
            labelHint,
          })
        }
        return makeBase({
          primarySlot: 'reactionStack',
          secondarySlots: ['handFan'],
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
          primarySlot: 'handFan',
          secondarySlots: ['actionDock'],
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
          primarySlot: 'actionDock',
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
          primarySlot: 'focusStage',
          targetRef,
          highlightIds,
          labelHint: message.target.label,
        })
      }

      // 5. Dedicated targeting prompt (ALWAYS surfaces clickable target chips AND board highlight!)
      // Even if targetRef is null or ghost/off-board, targetPrompt renders a clickable chip so nothing is lost.
      if (!targetRef || targetRef.kind === 'unknown') {
        return makeBase({
          primarySlot: 'fallback',
          targetRef,
          highlightIds,
          labelHint: labelHint ?? message.target.tag,
          isFallback: true,
          fallbackReason: `Unresolved TargetLabel: ${message.target.tag}`,
        })
      }

      return makeBase({
        primarySlot: 'targetPrompt',
        targetRef,
        highlightIds,
        labelHint,
      })
    }

    case MessageType.DONE: {
      if (isDamageAssignment) {
        return makeBase({
          primarySlot: 'focusStage',
          labelHint: message.label,
          isSkipOrDone: true,
        })
      }
      if (envelope.isWindow && !envelope.isPlayerWindow) {
        return makeBase({
          primarySlot: 'reactionStack',
          labelHint: message.label,
          isSkipOrDone: true,
        })
      }
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.label,
        isSkipOrDone: true,
      })
    }

    case MessageType.EFFECT_ACTION_BUTTON:
      return makeBase({
        primarySlot: envelope.isPlayerWindow ? 'actionDock' : 'focusStage',
        actionCategory: envelope.isPlayerWindow ? 'cardAbility' : null,
        labelHint: message.tooltip,
      })

    case MessageType.SCENARIO_LABEL:
      return makeBase({
        primarySlot: envelope.isPlayerWindow ? 'actionDock' : 'focusStage',
        actionCategory: envelope.isPlayerWindow ? 'cardAbility' : null,
        sourceRef: resolveEntityByTagAndId(game, 'ScenarioSource', message.scenarioId),
        labelHint: message.label,
      })

    case MessageType.LABEL: {
      const isDoneMulligan =
        message.label === 'doneWithMulligan' ||
        message.label === '$doneWithMulligan' ||
        message.label.toLowerCase().includes('mulligan')
      return makeBase({
        primarySlot: 'focusStage',
        isSkipOrDone: isDoneMulligan,
        labelHint: message.label,
      })
    }

    case MessageType.INVALID_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.label,
      })

    case MessageType.TOOLTIP_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.label,
      })

    case MessageType.COST_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.cost.tag,
      })

    case MessageType.INFO:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.flavor.title ?? null,
      })

    case MessageType.SKILL_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.skillType,
      })

    case MessageType.SKILL_LABEL_WITH_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.label,
      })

    case MessageType.CARD_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        targetRef: resolveEntityByTagAndId(game, 'CardCodeTarget', message.cardCode, message.cardCode),
        labelHint: message.cardCode,
      })

    case MessageType.CARD_PILE:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: `CardPile (${message.pile.length})`,
      })

    case MessageType.CHAOS_TOKEN_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        targetRef: resolveEntityByTagAndId(game, 'ChaosTokenFaceTarget', message.face),
        labelHint: message.face,
      })

    case MessageType.TOKEN_GROUP_CHOICE:
      return makeBase({
        primarySlot: 'focusStage',
        sourceRef: resolveEntityByTagAndId(game, 'InvestigatorSource', message.investigatorId),
        labelHint: 'ChaosTokenGroupChoice',
      })

    case MessageType.PORTRAIT_LABEL: {
      const targetRef = resolveEntityByTagAndId(game, 'InvestigatorTarget', message.investigatorId)
      return makeBase({
        primarySlot: 'focusStage',
        targetRef,
        highlightIds: collectHighlightIds(targetRef),
        labelHint: message.investigatorId,
      })
    }

    case MessageType.KEY_LABEL:
      return makeBase({
        primarySlot: 'targetPrompt',
        // A chaos token used as a key shows its face; any other key its name.
        labelHint: message.key.tag === 'TokenKey' ? message.key.contents.face : message.key.tag,
      })

    case MessageType.GRID_LABEL:
      return makeBase({
        primarySlot: 'targetPrompt',
        labelHint: message.gridLabel,
      })

    case MessageType.CONNECTION_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.connection,
      })

    case MessageType.TAROT_LABEL:
      return makeBase({
        primarySlot: 'focusStage',
        labelHint: message.tarotCard.arcana,
      })

    default: {
      const _exhaustive: never = message
      void _exhaustive
      return makeBase({
        primarySlot: 'fallback',
        isFallback: true,
        fallbackReason: `Unknown Message.tag: ${(message as { tag?: string })?.tag ?? 'unknown'}`,
        labelHint: (message as { label?: string; tag?: string })?.label ?? (message as { tag?: string })?.tag ?? 'Choice',
      })
    }
  }
}

function addToActionDock(dock: ActionDockBuckets, item: InterpretedChoice): void {
  if (!item.actionCategory) return
  if (item.actionCategory === 'endTurn') {
    dock.endTurn = item
    return
  }
  dock[item.actionCategory].push(item)
}

function addToReactionStack(stack: ReactionStackBuckets, item: InterpretedChoice): void {
  // Only one skip button; a second skip/done (e.g. Done beside Skip Triggers) is still a choice.
  if (item.isSkipOrDone && !stack.skipChoice) {
    stack.skipChoice = item
    return
  }
  for (const tag of item.windowTags) {
    if (!stack.windowTags.includes(tag)) stack.windowTags.push(tag)
  }
  switch (item.triggerKind) {
    case 'forced':
      stack.forced.push(item)
      break
    case 'reaction':
      stack.reactions.push(item)
      break
    case 'fast':
      stack.fasts.push(item)
      break
    case 'objective':
      stack.objectives.push(item)
      break
    default:
      stack.other.push(item)
      break
  }
}

/** Every choice in the action dock, endTurn included. */
export function actionDockChoices(dock: ActionDockBuckets): InterpretedChoice[] {
  const { endTurn, ...buckets } = dock
  return [...Object.values(buckets).flat(), ...(endTurn ? [endTurn] : [])]
}

function hasActionDockChoices(dock: ActionDockBuckets): boolean {
  return actionDockChoices(dock).length > 0
}

function hasAnyReactionTrigger(stack: ReactionStackBuckets): boolean {
  return (
    stack.forced.length > 0 ||
    stack.reactions.length > 0 ||
    stack.fasts.length > 0 ||
    stack.objectives.length > 0 ||
    stack.other.length > 0
  )
}

function determineWindowAndFocus(
  game: Game,
  envelope: QuestionEnvelope | null,
  actionDock: ActionDockBuckets,
  reactionStack: ReactionStackBuckets,
  damageAssignment: DamageAssignmentSummary | null,
  targetChoices: InterpretedChoice[],
  focusChoices: InterpretedChoice[],
  fallbackChoices: InterpretedChoice[],
  skillTestControls: InterpretedChoice[],
  skillTestCommitChoices: InterpretedChoice[],
): { windowKind: WindowKind; focusMode: FocusMode } {
  if (!envelope) {
    return { windowKind: 'idle', focusMode: 'none' }
  }

  if (envelope.isDedicatedScreen) {
    return { windowKind: 'dedicatedScreen', focusMode: 'dedicatedScreen' }
  }

  if (envelope.leafTag === QuestionType.READ || envelope.leafTag === QuestionType.CHOOSE_ONE_WIZARD) {
    return { windowKind: 'cardReveal', focusMode: 'cardReveal' }
  }

  if (envelope.isStructuredPicker) {
    return { windowKind: 'prompt', focusMode: 'structuredPicker' }
  }

  if (damageAssignment) {
    return { windowKind: 'damageAssignment', focusMode: 'damageAssignment' }
  }

  if (game.skillTest && questionConcernsSkillTest(game, envelope)) {
    // Nested triggered action during an outer skill test (e.g. Ursula Downs Elder Sign move -> reaction Investigate).
    // Yield central SkillTestFocusModal focus so ActionCommandDock, HandFan, and TargetPromptBar can resolve the action cleanly.
    const isNestedActionDuringSkillTest =
      !envelope.isWindow &&
      hasActionDockChoices(actionDock) &&
      skillTestControls.length === 0 &&
      skillTestCommitChoices.length === 0 &&
      reactionStack.forced.length === 0 &&
      reactionStack.reactions.length === 0 &&
      focusChoices.every((c) => c.isSkipOrDone)
    if (isNestedActionDuringSkillTest) {
      return { windowKind: 'action', focusMode: 'none' }
    }

    const hasForced = reactionStack.forced.length > 0
    const hasReaction = reactionStack.reactions.length > 0
    const hasFastOnly = !hasForced && !hasReaction && reactionStack.fasts.length > 0 && skillTestControls.length === 0
    const windowKind: WindowKind = hasForced
      ? 'forced'
      : hasReaction
        ? 'reaction'
        : hasFastOnly
          ? 'fast'
          : 'skillTest'
    return { windowKind, focusMode: 'skillTest' }
  }

  if (envelope.isPlayerWindow) {
    const hasModalOnlyChoices = focusChoices.length > 0 || fallbackChoices.length > 0
    return {
      windowKind: 'action',
      focusMode: hasModalOnlyChoices ? 'genericChoice' : 'none',
    }
  }

  if (envelope.isWindow || hasAnyReactionTrigger(reactionStack)) {
    const windowKind: WindowKind =
      reactionStack.forced.length > 0
        ? 'forced'
        : reactionStack.reactions.length > 0
          ? 'reaction'
          : 'fast'
    const focusMode: FocusMode =
      focusChoices.length > 0 || fallbackChoices.length > 0
        ? 'genericChoice'
        : targetChoices.length > 0
          ? 'targetPrompt'
          : 'none'
    return { windowKind, focusMode }
  }

  if (hasActionDockChoices(actionDock) && focusChoices.every((c) => c.isSkipOrDone)) {
    return { windowKind: 'action', focusMode: 'none' }
  }

  if (targetChoices.length > 0 && focusChoices.length === 0 && fallbackChoices.length === 0) {
    return { windowKind: 'targeting', focusMode: 'targetPrompt' }
  }

  if (targetChoices.length > 0 && focusChoices.every((c) => c.isSkipOrDone) && fallbackChoices.length === 0) {
    return { windowKind: 'targeting', focusMode: 'targetPrompt' }
  }

  // Keep final 0-cards-left Mulligan ("doneWithMulligan" only) on the same non-blocking TargetPromptBar
  if (
    targetChoices.length === 0 &&
    fallbackChoices.length === 0 &&
    focusChoices.length === 1 &&
    focusChoices[0].isSkipOrDone &&
    (focusChoices[0].labelHint ?? '').toLowerCase().includes('mulligan')
  ) {
    return { windowKind: 'targeting', focusMode: 'targetPrompt' }
  }

  if (focusChoices.length > 0 || fallbackChoices.length > 0 || targetChoices.length > 0) {
    return { windowKind: 'prompt', focusMode: 'genericChoice' }
  }

  return { windowKind: 'prompt', focusMode: 'none' }
}

function summarizeSeatQuestion(
  game: Game,
  seatPlayerId: string,
  activePlayerId: string,
): SeatQuestionSummary | null {
  const question = game.question?.[seatPlayerId]
  if (!question) return null
  const envelope = unwrapQuestion(question)
  const investigatorId = findInvestigatorIdForPlayer(game, seatPlayerId)

  let hasForced = false
  let hasReaction = false
  let hasFast = false
  let isSkippable = false

  for (const { message } of envelope.indexedChoices) {
    if (message.tag === MessageType.SKIP_TRIGGERS_BUTTON) {
      isSkippable = true
      continue
    }
    if (message.tag === MessageType.ABILITY_LABEL) {
      const { leafType } = unwrapAbilityType(message.ability.type)
      if (
        leafType.tag === 'ForcedAbility' ||
        leafType.tag === 'ForcedAbilityWithCost' ||
        leafType.tag === 'SilentForcedAbility' ||
        leafType.tag === 'Haunted' ||
        leafType.tag === 'Cosmos' ||
        leafType.tag === 'CustomKeywordAbility'
      ) {
        hasForced = true
      } else if (
        leafType.tag === 'ReactionAbility' ||
        leafType.tag === 'CustomizationReaction' ||
        leafType.tag === 'ConstantReaction'
      ) {
        hasReaction = true
      } else if (leafType.tag === 'FastAbility') {
        hasFast = true
      }
    }
  }

  let windowKind: WindowKind = 'prompt'
  if (envelope.isDedicatedScreen) windowKind = 'dedicatedScreen'
  else if (envelope.leafTag === QuestionType.READ || envelope.leafTag === QuestionType.CHOOSE_ONE_WIZARD) windowKind = 'cardReveal'
  else if (hasDamageAssignmentChoices(game, seatPlayerId, envelope.indexedChoices)) windowKind = 'damageAssignment'
  else if (game.skillTest && questionConcernsSkillTest(game, envelope)) windowKind = 'skillTest'
  else if (envelope.isPlayerWindow) windowKind = 'action'
  else if (hasForced) windowKind = 'forced'
  else if (hasReaction) windowKind = 'reaction'
  else if (hasFast || envelope.isWindow) windowKind = 'fast'

  return {
    playerId: seatPlayerId,
    investigatorId,
    windowKind,
    choiceCount: envelope.indexedChoices.length,
    hasForced,
    hasReaction,
    hasFast,
    isSkippable,
    isCurrentPlayer: seatPlayerId === activePlayerId,
  }
}

function buildConservationReport(
  rawChoices: IndexedChoice[],
  actionDock: ActionDockBuckets,
  reactionStack: ReactionStackBuckets,
  handChoices: InterpretedChoice[],
  targetChoices: InterpretedChoice[],
  focusChoices: InterpretedChoice[],
  fallbackChoices: InterpretedChoice[],
  damageAssignment: DamageAssignmentSummary | null,
  skillTestControls: InterpretedChoice[],
  allChoices: InterpretedChoice[],
): ChoiceConservationReport {
  const covered = new Set<number>()
  const mark = (items: InterpretedChoice[]) => {
    for (const item of items) covered.add(item.index)
  }

  mark(actionDock.investigate)
  mark(actionDock.move)
  mark(actionDock.fight)
  mark(actionDock.evade)
  mark(actionDock.engage)
  mark(actionDock.parley)
  mark(actionDock.explore)
  mark(actionDock.resign)
  mark(actionDock.draw)
  mark(actionDock.resource)
  mark(actionDock.playCard)
  mark(actionDock.cardAbility)
  if (actionDock.endTurn) covered.add(actionDock.endTurn.index)

  mark(reactionStack.forced)
  mark(reactionStack.reactions)
  mark(reactionStack.fasts)
  mark(reactionStack.objectives)
  mark(reactionStack.other)
  if (reactionStack.skipChoice) covered.add(reactionStack.skipChoice.index)

  mark(handChoices)
  mark(targetChoices)
  mark(focusChoices)
  mark(fallbackChoices)
  if (damageAssignment) {
    mark(damageAssignment.choices)
    if (damageAssignment.doneChoice) covered.add(damageAssignment.doneChoice.index)
  }
  mark(skillTestControls)

  const missingIndices: number[] = []
  for (const { index } of rawChoices) {
    if (!covered.has(index)) {
      missingIndices.push(index)
      const item = allChoices[index]
      if (item) {
        item.primarySlot = 'fallback'
        item.isFallback = true
        item.fallbackReason = item.fallbackReason ?? 'Recovered by Choice Conservation Law'
        fallbackChoices.push(item)
        covered.add(index)
      }
    }
  }

  return {
    rawChoiceCount: rawChoices.length,
    interpretedCount: covered.size,
    missingIndices,
    fallbackIndices: fallbackChoices.map((c) => c.index),
    conserved: missingIndices.length === 0 && covered.size === rawChoices.length,
  }
}

/**
 * Total, exhaustive backend-protocol interpreter.
 * Transforms `(game, playerId)` into a complete `ActionHubViewModel`
 * guaranteeing the Choice Conservation Law (0..N-1 choices are never silently dropped).
 */
export function interpretGameChoices(game: Game, playerId: string): ActionHubViewModel {
  const investigatorId = findInvestigatorIdForPlayer(game, playerId)
  const rawQuestion = game.question?.[playerId] ?? null
  const envelope = rawQuestion ? unwrapQuestion(rawQuestion) : null

  const actionDock = emptyActionDock()
  const reactionStack = emptyReactionStack()
  const handChoices: InterpretedChoice[] = []
  const skillTestCommitChoices: InterpretedChoice[] = []
  const targetChoices: InterpretedChoice[] = []
  const focusChoices: InterpretedChoice[] = []
  const fallbackChoices: InterpretedChoice[] = []
  const skillTestControls: InterpretedChoice[] = []
  const allChoices: InterpretedChoice[] = []

  const damageTokens = envelope
    ? hasDamageAssignmentChoices(game, playerId, envelope.indexedChoices)
    : null
  const isDamageAssignment = damageTokens !== null
  let damageAssignment: DamageAssignmentSummary | null = damageTokens
    ? {
        damage: damageTokens.damage,
        horror: damageTokens.horror,
        choices: [],
        doneChoice: null,
      }
    : null

  if (envelope) {
    for (const indexed of envelope.indexedChoices) {
      const item = classifySingleChoice(game, indexed, envelope, isDamageAssignment)
      allChoices.push(item)

      if (
        item.message.tag === MessageType.TARGET_LABEL &&
        isSkillTestCommitChoice(game, item.message, item.targetRef, envelope)
      ) {
        skillTestCommitChoices.push(item)
      }

      // Route to primary slot
      if (
        item.message.tag === MessageType.START_SKILL_TEST_BUTTON ||
        item.message.tag === MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON
      ) {
        skillTestControls.push(item)
        focusChoices.push(item)
        continue
      }

      if (damageAssignment) {
        if (
          (item.message.tag === MessageType.COMPONENT_LABEL ||
            item.message.tag === MessageType.AUXILIARY_COMPONENT_LABEL) &&
          isDamageOrHorrorComponent(item.message.component)
        ) {
          damageAssignment.choices.push(item)
          continue
        }
        if (item.message.tag === MessageType.DONE) {
          damageAssignment.doneChoice = item
          continue
        }
      }

      const routeToSlot = (slot: PresentationSlot) => {
        switch (slot) {
          case 'actionDock':
            addToActionDock(actionDock, item)
            break
          case 'reactionStack':
            addToReactionStack(reactionStack, item)
            break
          case 'handFan':
            handChoices.push(item)
            break
          case 'targetPrompt':
            targetChoices.push(item)
            break
          case 'focusStage':
            focusChoices.push(item)
            break
          case 'fallback':
            fallbackChoices.push(item)
            break
        }
      }

      routeToSlot(item.primarySlot)
      for (const secondary of item.secondarySlots) {
        if (secondary !== item.primarySlot) {
          routeToSlot(secondary)
        }
      }
    }
  }

  // If damageAssignment had zero soak components (defensive), clear it.
  if (damageAssignment && damageAssignment.choices.length === 0) {
    damageAssignment = null
  }

  const conservation = buildConservationReport(
    envelope?.indexedChoices ?? [],
    actionDock,
    reactionStack,
    handChoices,
    targetChoices,
    focusChoices,
    fallbackChoices,
    damageAssignment,
    skillTestControls,
    allChoices,
  )

  const { windowKind, focusMode } = determineWindowAndFocus(
    game,
    envelope,
    actionDock,
    reactionStack,
    damageAssignment,
    targetChoices,
    focusChoices,
    fallbackChoices,
    skillTestControls,
    skillTestCommitChoices,
  )

  // Mutually exclusive central focus modal owner (prevents stacked modals like DamageSoak over SkillTest).
  // When a nested triggered action interrupts an outer skill test (`windowKind === 'action'`),
  // keep `activeFocusSurface = 'none'` so SkillTestFocusModal yields cleanly to ActionCommandDock & TargetPromptBar.
  let activeFocusSurface: FocusMode = focusMode
  if (damageAssignment) {
    activeFocusSurface = 'damageAssignment'
  } else if (
    focusMode === 'none' &&
    game.skillTest &&
    windowKind !== 'action' &&
    // A seat with nothing to answer watches the test; one asked something else is not on it.
    (!envelope || envelope.indexedChoices.length === 0 || questionConcernsSkillTest(game, envelope))
  ) {
    activeFocusSurface = 'skillTest'
  }

  const promptSourceRef = envelope?.sources[0]
    ? resolveSourceEntity(game, envelope.sources[0])
    : null

  const seatQuestions = Object.keys(game.question ?? {})
    .map((pid) => summarizeSeatQuestion(game, pid, playerId))
    .filter((s): s is SeatQuestionSummary => s !== null)

  return {
    playerId,
    investigatorId,
    phase: game.phase,
    phaseStep: game.phaseStep ?? null,
    envelope,
    windowKind,
    focusMode,
    activeFocusSurface,
    promptTitle: envelope?.labels[0] ?? envelope?.tooltips[0] ?? null,
    promptSourceRef,
    allChoices,
    actionDock,
    reactionStack,
    handChoices,
    skillTestCommitChoices,
    targetChoices,
    focusChoices,
    fallbackChoices,
    damageAssignment,
    skillTestControls,
    seatQuestions,
    conservation,
  }
}

function hasSearchedCards(game: Game, playerId: string): boolean {
  const inv = Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId)
  if (Object.values(inv?.foundCards ?? {}).some((cards) => cards.length > 0)) return true
  if (Object.values(game.scenario?.foundCards ?? {}).some((cards) => cards.length > 0)) return true
  if (Object.values(game.foundCards ?? {}).some((cards) => cards.length > 0)) return true
  return false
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
 * structured pickers, >10 card choice picker, ghost abilities) remain untouched.
 */
export function isGenericChoiceModalQuestion(
  game: Game,
  playerId: string,
  existingHub?: ActionHubViewModel,
): boolean {
  const rawQuestion = game.question?.[playerId]
  if (!rawQuestion) return false
  const hub = existingHub ?? interpretGameChoices(game, playerId)
  if (hub.activeFocusSurface !== 'genericChoice') return false
  if (!hub.envelope) return false
  if (hub.focusChoices.length === 0 && hub.fallbackChoices.length === 0) return false

  // Defer to specialized dedicated / legacy modals
  if (game.skillTest !== null && questionConcernsSkillTest(game, hub.envelope)) return false
  if (hub.damageAssignment !== null) return false
  if (hub.envelope.isDedicatedScreen || hub.envelope.isStructuredPicker) return false
  if (
    hub.envelope.leafTag === QuestionType.READ ||
    hub.envelope.leafTag === QuestionType.CHOOSE_ONE_WIZARD
  ) {
    return false
  }
  if (isCollectionSearch(game, playerId)) return false
  if (hasCollectionWrapper(rawQuestion)) return false
  if (findStoryCardRead(game, playerId) || findStoryCardChoiceRead(game, playerId)) return false
  if (putBackInAnyOrderPicks(game, playerId) !== null) return false
  if (hasSearchedCards(game, playerId)) return false
  if (hasNonPendingFocusedCards(game, playerId)) return false
  if ((game.focusedChaosTokens?.length ?? 0) > 0) return false
  if ((game.scenario?.chaosBag?.choice ?? null) !== null) return false

  let cardLabelCount = 0
  for (const item of hub.focusChoices) {
    const msg = item.message
    if (msg.tag === MessageType.TOKEN_GROUP_CHOICE || msg.tag === MessageType.CARD_PILE) {
      return false
    }
    if (msg.tag === MessageType.ABILITY_LABEL && abilityNeedsGhostModal(game, msg)) {
      return false
    }
    if (msg.tag === MessageType.CARD_LABEL) {
      if (msg.flippable) return false
      cardLabelCount++
      if (cardLabelCount > 10) return false
    }
  }

  return true
}

/**
 * Returns true when TargetPromptBar already owns an investigator-only target prompt
 * without any focused/searched cards or chaos tokens, so ChoiceModal does not open a
 * redundant portrait modal on top of TargetPromptBar.
 */
export function isTargetPromptHandledByHud(
  game: Game,
  playerId: string,
  existingHub?: ActionHubViewModel,
): boolean {
  const rawQuestion = game.question?.[playerId]
  if (!rawQuestion) return false
  const hub = existingHub ?? interpretGameChoices(game, playerId)
  if (hub.activeFocusSurface !== 'targetPrompt') return false
  const hasTargetsOrDone =
    hub.targetChoices.length > 0 || hub.focusChoices.some((c) => c.isSkipOrDone)
  if (!hasTargetsOrDone) return false
  if (game.skillTest !== null) return false
  if (hub.damageAssignment !== null) return false
  if (hub.envelope?.isDedicatedScreen || hub.envelope?.isStructuredPicker) return false
  if (hasSearchedCards(game, playerId) || hasNonPendingFocusedCards(game, playerId)) return false
  if ((game.focusedChaosTokens?.length ?? 0) > 0) return false
  if ((game.scenario?.chaosBag?.choice ?? null) !== null) return false
  return true
}
