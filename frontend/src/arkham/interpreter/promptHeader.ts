import { formatCost } from '@/arkham/cost'
import { localizeEngineText } from '@/arkham/engineText'
import { handleEmbeddedI18n } from '@/arkham/i18n'
import type { Game } from '@/arkham/types/Game'
import { MessageType } from '@/arkham/types/Message'
import { QuestionType } from '@/arkham/types/Question'
import type { useDbCardStore } from '@/stores/dbCards'
import { collectMessageTags } from './protocolEnvelope'
import { resolveEntityDisplayName } from './choiceDisplay'
import { faceUp } from './interpretGameChoices'
import type { ActionHubViewModel, EntityRef, InterpretedChoice } from './types'

type TranslateFn = (key: string, params?: Record<string, unknown>) => string

export interface PromptHeaderOptions {
  /** Override the choice list inspected (e.g. mid-test targetChoices inside SkillTestFocusModal). */
  choices?: readonly InterpretedChoice[]
  /** Fallback action source remembered from the previous click (e.g. FightLabel weapon). */
  fallbackSourceRef?: EntityRef | null
  /** Prefer modal-style default ("선택하세요") vs target-bar default ("대상을 선택하세요"). */
  defaultStyle?: 'target' | 'choice'
  /** The source left out of the prompt: the caller shows it on its own line (promptSourceName). */
  sourceApart?: boolean
}

/**
 * Inspects `TargetLabel.messages` across a group of target choices to infer a specific
 * human-readable prompt key (covering all major backend Runner / ActiveCost / Lifted patterns).
 */
function inferPromptKeyFromTargetMessages(
  choices: readonly InterpretedChoice[],
): string | null {
  const nonSkip = choices.filter((c) => !c.isSkipOrDone)
  if (nonSkip.length === 0) return null
  const targetLabels = nonSkip.filter((c) => c.message.tag === MessageType.TARGET_LABEL)
  if (targetLabels.length === 0 || targetLabels.length !== nonSkip.length) return null

  const allTagSets = targetLabels.map((c) =>
    collectMessageTags(c.message.tag === MessageType.TARGET_LABEL ? c.message.messages : undefined, 4),
  )
  const everyHas = (...candidates: string[]) =>
    allTagSets.every((tags) => candidates.some((cand) => tags.includes(cand)))
  const anyHas = (...candidates: string[]) =>
    allTagSets.some((tags) => candidates.some((cand) => tags.includes(cand)))
  const allInHand = targetLabels.every((c) => c.targetRef?.inHand)

  if (everyHas('AdvanceAgendaBy', 'AdvanceAgenda')) return 'hud.prompts.advanceAgenda'
  if (everyHas('AdvanceAct')) return 'hud.prompts.advanceAct'
  if (everyHas('RefillSlots')) return 'hud.prompts.refillSlots'
  if (everyHas('EnemyAttack')) return 'hud.prompts.enemyAttackOrder'
  if (everyHas('SkillTestCommitCard', 'SkillTestUncommitCard')) return 'hud.prompts.commitCard'
  if (everyHas('InitiatePlayCardWithWindows', 'InitiatePlayCard', 'PlayCard')) return 'hud.prompts.playCard'
  if (everyHas('DiscardCard', 'HandDiscardCost')) return 'hud.prompts.discardCard'
  if (everyHas('PayCost')) {
    if (allInHand) return 'hud.prompts.discardCard'
    if (anyHas('ExhaustCost', 'ExhaustAssetCost', 'Exhaust')) return 'hud.prompts.exhaustTarget'
    if (anyHas('DiscardAssetCost', 'DiscardCost', 'Discard')) return 'hud.prompts.discardTarget'
    if (anyHas('UseCost', 'SpendUses')) return 'hud.prompts.spendUses'
    if (anyHas('DoomCost', 'PlaceDoom')) return 'hud.prompts.placeDoom'
    if (anyHas('DamageCost', 'DamageAssetCost', 'InvestigatorDamageCost')) return 'hud.prompts.dealDamage'
    if (anyHas('HorrorCost', 'HorrorAssetCost')) return 'hud.prompts.dealHorror'
    if (anyHas('FlipScarletKeyCost', 'Flip')) return 'hud.prompts.flipTarget'
    if (anyHas('ReturnToHandCost', 'ReturnToHand')) return 'hud.prompts.returnToHand'
    return 'hud.prompts.payCostGeneric'
  }
  if (everyHas('Discard', 'ToDiscard')) return allInHand ? 'hud.prompts.discardCard' : 'hud.prompts.discardTarget'
  if (everyHas('Exhaust')) return 'hud.prompts.exhaustTarget'
  if (everyHas('DealDamage', 'EnemyDamage', 'NonAttackDamageEffect', 'InvestigatorAssignDamage')) {
    return 'hud.prompts.dealDamage'
  }
  if (everyHas('HealDamage', 'HealDamageDelayed')) return 'hud.prompts.healDamage'
  if (everyHas('HealHorror', 'HealHorrorDelayed')) return 'hud.prompts.healHorror'
  if (everyHas('HunterMove')) return 'hud.prompts.hunterOrder'
  if (everyHas('EnemyMove')) return 'hud.prompts.enemyMove'
  if (everyHas('EnemySpawn', 'SpawnEnemyAt')) return 'hud.prompts.enemySpawn'
  if (everyHas('EnemyEngageInvestigator')) return 'hud.prompts.engageTarget'
  if (everyHas('Move', 'MoveTo', 'MoveUntil', 'MoveAction')) return 'hud.prompts.moveToLocation'
  if (everyHas('DiscoverClues')) return 'hud.prompts.discoverClues'
  if (everyHas('PlaceDoom')) return 'hud.prompts.placeDoom'
  if (everyHas('RemoveDoom')) return 'hud.prompts.removeDoom'
  if (everyHas('AddUses')) return 'hud.prompts.addUses'
  if (everyHas('SpendUses')) return 'hud.prompts.spendUses'
  if (everyHas('MoveTokens')) return 'hud.prompts.moveTokens'
  if (everyHas('PlaceTokens')) return 'hud.prompts.placeTokens'
  if (everyHas('RemoveTokens')) return 'hud.prompts.removeTokens'
  if (everyHas('Flip')) return 'hud.prompts.flipTarget'
  if (everyHas('ReturnToHand')) return 'hud.prompts.returnToHand'
  if (everyHas('ShuffleCardsIntoDeck')) return 'hud.prompts.shuffleIntoDeck'
  if (everyHas('AddToVictory')) return 'hud.prompts.addToVictory'
  if (everyHas('DrawEncounterCard', 'InvestigatorDrewEncounterCard')) return 'hud.prompts.drawEncounter'

  return null
}

/**
 * Exhaustive UI choice-type (`MessageType`, 32 variants) prompt inference when
 * no explicit label, cost, or message-tag intent was detected.
 */
function inferPromptKeyFromChoices(
  choices: readonly InterpretedChoice[],
): string | null {
  const nonSkip = choices.filter((c) => !c.isSkipOrDone)
  if (nonSkip.length === 0) return null

  if (nonSkip.every((c) => c.actionCategory === 'fight')) return 'hud.prompts.fightTarget'
  if (nonSkip.every((c) => c.actionCategory === 'evade')) return 'hud.prompts.evadeTarget'
  if (nonSkip.every((c) => c.actionCategory === 'engage')) return 'hud.prompts.engageTarget'
  if (nonSkip.every((c) => c.actionCategory === 'move')) return 'hud.prompts.moveToLocation'
  if (
    nonSkip.some((c) => c.actionCategory === 'investigate') &&
    nonSkip.every((c) => c.actionCategory === 'investigate' || c.actionCategory === 'playCard')
  ) {
    return 'hud.prompts.triggeredInvestigate'
  }
  if (nonSkip.every((c) => c.actionCategory !== null)) {
    return 'hud.prompts.triggeredAction'
  }

  const tags = new Set(nonSkip.map((c) => c.message.tag))
  if (tags.size === 1) {
    const onlyTag = nonSkip[0].message.tag
    switch (onlyTag) {
      // Fight / Evade / Engage labels carry an actionCategory and are named above.
      case MessageType.SKILL_LABEL:
      case MessageType.SKILL_LABEL_WITH_LABEL:
        return 'hud.prompts.chooseSkill'
      case MessageType.CHAOS_TOKEN_LABEL:
      case MessageType.TOKEN_GROUP_CHOICE:
        return 'hud.prompts.chooseChaosToken'
      case MessageType.PORTRAIT_LABEL:
        return 'hud.prompts.chooseInvestigator'
      case MessageType.KEY_LABEL:
        return 'hud.prompts.chooseKey'
      case MessageType.GRID_LABEL:
        return 'hud.prompts.chooseGrid'
      case MessageType.CONNECTION_LABEL:
        return 'hud.prompts.chooseConnection'
      case MessageType.TAROT_LABEL:
        return 'hud.prompts.chooseTarot'
      case MessageType.COST_LABEL:
        return 'hud.prompts.chooseCost'
      case MessageType.CARD_LABEL:
      case MessageType.CARD_PILE:
        return 'hud.prompts.chooseCard'
      case MessageType.ABILITY_LABEL:
      case MessageType.EFFECT_ACTION_BUTTON:
      case MessageType.SCENARIO_LABEL:
        return 'hud.prompts.chooseAbility'
      case MessageType.TARGET_LABEL: {
        const kinds = new Set(nonSkip.map((c) => c.targetRef?.kind).filter(Boolean))
        if (kinds.size === 1) {
          const kind = nonSkip[0].targetRef?.kind
          if (kind === 'investigator') return 'hud.prompts.chooseInvestigator'
          if (kind === 'enemy') return 'hud.prompts.chooseEnemy'
          if (kind === 'location') return 'hud.prompts.chooseLocation'
          if (kind === 'asset') return 'hud.prompts.chooseAsset'
          if (kind === 'card' || nonSkip.every((c) => c.targetRef?.inHand)) {
            return 'hud.prompts.chooseCard'
          }
          if (kind === 'chaosToken') return 'hud.prompts.chooseChaosToken'
          if (kind === 'tarot') return 'hud.prompts.chooseTarot'
        }
        return null
      }
      default:
        return null
    }
  }

  return null
}

/**
 * Exhaustive leaf `QuestionType` (30 variants) prompt fallback.
 */
function inferPromptKeyFromQuestionType(leafTag: QuestionType | undefined): string | null {
  switch (leafTag) {
    case QuestionType.CHOOSE_ONE_AT_A_TIME:
    case QuestionType.CHOOSE_ONE_AT_A_TIME_WITH_AUTO:
      return 'hud.prompts.resolveOrder'
    case QuestionType.CHOOSE_ONE_FROM_EACH:
      return 'hud.prompts.chooseOneFromEach'
    case QuestionType.CHOOSE_AMOUNTS:
    case QuestionType.CHOOSE_PAYMENT_AMOUNTS:
    case QuestionType.CHOOSE_EXCHANGE_AMOUNTS:
      return 'hud.prompts.chooseAmount'
    case QuestionType.DROP_DOWN:
      return 'hud.prompts.chooseDropdown'
    case QuestionType.PICK_SUPPLIES:
      return 'hud.prompts.chooseSupplies'
    case QuestionType.PICK_DESTINY:
      return 'hud.prompts.chooseDestiny'
    case QuestionType.CHOOSE_FROM_COLLECTION:
      return 'hud.prompts.chooseCard'
    default:
      return null
  }
}

/** The heading of a screen asked about what lies face up (faceUp): the reveal, by its kind. */
export const faceUpTitleKey = (kind: 'tokens' | 'cards'): string =>
  kind === 'tokens' ? 'hud.windows.RevealChaosToken' : 'hud.dock.cardsFaceUp'

function formatRawLabel(raw: string, t: TranslateFn): string {
  if (raw.startsWith('$')) {
    return handleEmbeddedI18n(raw, t as (key: string, params?: Record<string, unknown>) => string)
  }
  return localizeEngineText(raw)
}

/**
 * Unified contextual prompt header resolver covering:
 * 1. Explicit `QuestionLabel.label` / `QuestionWithSource.tooltip`
 * 2. `PayCostQuestion.cost` via `formatCost`
 * 3. `TargetLabel.messages` execution tags (Discard, PayCost, Exhaust, Move, Heal, Tokens, etc.)
 * 4. All 32 `MessageType` UI choice types
 * 5. All 30 `QuestionType` leaf variants + selection count (`ChooseN`, `ChooseUpToN`, `ChooseSome`)
 * 6. Automatic `{source} — ` prefix when `promptSourceRef` / `fallbackSourceRef` is known
 */
/** The name of the card the question comes from, as resolvePromptHeader reads it ('' for none). */
export function promptSourceName(
  hub: ActionHubViewModel,
  game: Game,
  dbCards: ReturnType<typeof useDbCardStore>,
  t: TranslateFn,
  options: PromptHeaderOptions = {},
): string {
  if (hub.promptTitle && hub.promptTitle !== '@none') return ''
  const ref =
    hub.promptSourceRef ??
    (hub.surface !== 'actions' && !hub.envelope?.isPlayerWindow ? options.fallbackSourceRef ?? null : null)
  const name = ref ? resolveEntityDisplayName(game, dbCards, ref, t) : ''
  // A name not found reads back as the bare id: no name is better than that.
  return name === ref?.id ? '' : name
}

function faceUpKey(game: Game, playerId: string): string | null {
  const kind = faceUp(game, playerId)
  return kind ? faceUpTitleKey(kind) : null
}

export function resolvePromptHeader(
  hub: ActionHubViewModel,
  game: Game,
  dbCards: ReturnType<typeof useDbCardStore>,
  t: TranslateFn,
  options: PromptHeaderOptions = {},
): string {
  const envelope = hub.envelope
  const choices = options.choices ?? hub.allChoices

  // 1. Explicit backend QuestionLabel / QuestionWithSource tooltip
  const explicitRaw = hub.promptTitle && hub.promptTitle !== '@none' ? hub.promptTitle : null
  if (explicitRaw) {
    return formatRawLabel(explicitRaw, t)
  }

  const sourceName = options.sourceApart ? '' : promptSourceName(hub, game, dbCards, t, options)

  const withSource = (prompt: string): string => {
    if (!sourceName || prompt.includes(sourceName)) return prompt
    return t('hud.prompts.withSource', { source: sourceName, prompt })
  }

  // 2. PayCostQuestion carries an exact structured Cost -> localize with formatCost()
  if (envelope && envelope.costs.length > 0) {
    const costText = formatCost(envelope.costs[0], t)
    if (costText && costText !== 'X') {
      return withSource(t('hud.prompts.payCost', { cost: costText }))
    }
  }

  // 3. Infer from TargetLabel.messages execution tags, EnemyPhase order, UI choice MessageType, then QuestionType
  const isEnemyPhaseAttackOrder =
    (envelope?.leafTag === QuestionType.CHOOSE_ONE_AT_A_TIME ||
      envelope?.leafTag === QuestionType.CHOOSE_ONE_AT_A_TIME_WITH_AUTO) &&
    game.phase === 'EnemyPhase' &&
    choices.length > 0 &&
    choices.every((c) => c.targetRef?.kind === 'enemy')

  const inferredKey =
    inferPromptKeyFromTargetMessages(choices) ??
    (isEnemyPhaseAttackOrder ? 'hud.prompts.enemyAttackOrder' : null) ??
    inferPromptKeyFromChoices(choices) ??
    inferPromptKeyFromQuestionType(envelope?.leafTag) ??
    // Nothing in the question says what it is about, but the table does: what lies face up
    // (the Cardroom's 결과 적용 after its token). Only state, never a guess at the cause.
    faceUpKey(game, hub.playerId) ??
    (options.defaultStyle === 'choice' ? 'hud.prompts.defaultChoice' : 'hud.prompts.defaultTarget')

  let basePrompt = t(inferredKey)

  // 4. Append selection count / cardinality for ChooseN, ChooseUpToN, ChooseSome
  if (envelope) {
    const amount = envelope.selectionAmount
    if (envelope.leafTag === QuestionType.CHOOSE_N && amount && amount > 1) {
      basePrompt = t('hud.prompts.withCountExact', { prompt: basePrompt, count: amount })
    } else if (envelope.leafTag === QuestionType.CHOOSE_UP_TO_N && amount && amount > 0) {
      basePrompt = t('hud.prompts.withCountUpTo', { prompt: basePrompt, count: amount })
    } else if (
      envelope.leafTag === QuestionType.CHOOSE_SOME ||
      envelope.leafTag === QuestionType.CHOOSE_SOME_1
    ) {
      basePrompt = t('hud.prompts.withSome', { prompt: basePrompt })
    }
  }

  return withSource(basePrompt)
}
