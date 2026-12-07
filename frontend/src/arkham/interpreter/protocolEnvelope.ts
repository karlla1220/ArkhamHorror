import { cardId, toCardContents } from '@/arkham/types/Card'
import type { Cost } from '@/arkham/types/Cost'
import type { FlavorText } from '@/arkham/types/FlavorText'
import type { Game } from '@/arkham/types/Game'
import { MessageType, type AbilityLabelWindow, type Message } from '@/arkham/types/Message'
import { QuestionType, type Question } from '@/arkham/types/Question'
import type { Source } from '@/arkham/types/Source'
import type { Target } from '@/arkham/types/Target'
import type { EntityRef, IndexedChoice, QuestionEnvelope } from './types'

const DEDICATED_SCREEN_TAGS = new Set<QuestionType>([
  QuestionType.CHOOSE_DECK,
  QuestionType.CHOOSE_JOIN_DECK,
  QuestionType.CHOOSE_UPGRADE_DECK,
  QuestionType.PICK_SCENARIO_SETTINGS,
  QuestionType.PICK_CAMPAIGN_SETTINGS,
  QuestionType.PICK_CAMPAIGN_SPECIFIC,
  QuestionType.PICK_SCENARIO_SPECIFIC,
  QuestionType.CONTINUE_CAMPAIGN,
])

const STRUCTURED_PICKER_TAGS = new Set<QuestionType>([
  QuestionType.CHOOSE_PAYMENT_AMOUNTS,
  QuestionType.CHOOSE_AMOUNTS,
  QuestionType.CHOOSE_EXCHANGE_AMOUNTS,
  QuestionType.DROP_DOWN,
  QuestionType.PICK_SUPPLIES,
  QuestionType.PICK_DESTINY,
  QuestionType.CHOOSE_FROM_COLLECTION,
])

/**
 * Extracts raw indexed choices from a leaf Question.
 * Mirrors `Game.ts`'s `questionChoices` while also supporting `ChooseOneFromEach`
 * and `PayCostQuestion` (which `Game.ts` omitted).
 */
export function extractLeafChoices(leaf: Question): IndexedChoice[] {
  const wrap = (messages: Message[]): IndexedChoice[] =>
    messages.map((message, index) => ({ index, message }))

  switch (leaf.tag) {
    case QuestionType.CHOOSE_ONE:
    case QuestionType.CHOOSE_ONE_FROM_EACH:
    case QuestionType.CHOOSE_N:
    case QuestionType.CHOOSE_UP_TO_N:
    case QuestionType.CHOOSE_SOME:
    case QuestionType.CHOOSE_SOME_1:
    case QuestionType.CHOOSE_ONE_AT_A_TIME:
    case QuestionType.PICK_SUPPLIES:
      return wrap(leaf.choices)

    case QuestionType.CHOOSE_ONE_AT_A_TIME_WITH_AUTO:
      return wrap([{ tag: MessageType.LABEL, label: leaf.label }, ...leaf.choices])

    case QuestionType.CHOOSE_FROM_COLLECTION:
      return wrap(
        leaf.cardCodes.map((cardCode) => ({
          tag: MessageType.CARD_LABEL,
          cardCode,
          flippable: false,
        })),
      )

    case QuestionType.READ:
      return wrap(leaf.readChoices.contents)

    case QuestionType.CHOOSE_ONE_WIZARD:
      return wrap(
        leaf.wizardChoices.map(({ label }) => ({
          tag: MessageType.LABEL,
          label,
        })),
      )

    case QuestionType.QUESTION_LABEL:
    case QuestionType.QUESTION_WITH_SOURCE:
    case QuestionType.PAY_COST_QUESTION:
      return extractLeafChoices(leaf.question)

    case QuestionType.CHOOSE_PAYMENT_AMOUNTS:
    case QuestionType.CHOOSE_AMOUNTS:
    case QuestionType.CHOOSE_EXCHANGE_AMOUNTS:
    case QuestionType.DROP_DOWN:
    case QuestionType.PICK_DESTINY:
    case QuestionType.CHOOSE_DECK:
    case QuestionType.CHOOSE_JOIN_DECK:
    case QuestionType.CHOOSE_UPGRADE_DECK:
    case QuestionType.PICK_SCENARIO_SETTINGS:
    case QuestionType.PICK_CAMPAIGN_SETTINGS:
    case QuestionType.PICK_CAMPAIGN_SPECIFIC:
    case QuestionType.PICK_SCENARIO_SPECIFIC:
    case QuestionType.CONTINUE_CAMPAIGN:
      return []

    default: {
      // Defensive fallback for any unknown future backend Question carrying `choices`.
      const fallback = (leaf as { choices?: unknown }).choices
      if (Array.isArray(fallback)) {
        return wrap(fallback as Message[])
      }
      return []
    }
  }
}

/**
 * Unwraps nested wrapper questions (`QuestionLabel`, `PayCostQuestion`, `QuestionWithSource`)
 * in any order, preserving every piece of wrapper metadata alongside the leaf question.
 */
export function unwrapQuestion(question: Question): QuestionEnvelope {
  const labels: string[] = []
  const costs: Cost[] = []
  const sources: Source[] = []
  const tooltips: string[] = []
  const promptCards: string[] = []
  let flavorText: FlavorText | null = null

  let current: Question = question
  let guard = 0
  while (guard < 16) {
    guard++
    if (current.tag === QuestionType.QUESTION_LABEL) {
      if (current.label) labels.push(current.label)
      if (Array.isArray(current.cards)) promptCards.push(...current.cards)
      current = current.question
      continue
    }
    if (current.tag === QuestionType.PAY_COST_QUESTION) {
      costs.push(current.cost)
      current = current.question
      continue
    }
    if (current.tag === QuestionType.QUESTION_WITH_SOURCE) {
      sources.push(current.source)
      if (current.tooltip) tooltips.push(current.tooltip)
      current = current.question
      continue
    }
    break
  }

  if (current.tag === QuestionType.READ) {
    flavorText = current.flavorText
    if (Array.isArray(current.readCards)) promptCards.push(...current.readCards)
  } else if (current.tag === QuestionType.CHOOSE_ONE_WIZARD) {
    flavorText = current.flavorText
  } else if (current.tag === QuestionType.CHOOSE_FROM_COLLECTION) {
    sources.push(current.source)
  } else if (current.tag === QuestionType.CHOOSE_EXCHANGE_AMOUNTS) {
    sources.push(current.source)
  } else if (current.tag === QuestionType.CHOOSE_PAYMENT_AMOUNTS || current.tag === QuestionType.CHOOSE_AMOUNTS) {
    if (current.label) labels.push(current.label)
  }

  const isPlayerWindow =
    current.tag === QuestionType.CHOOSE_ONE && current.isPlayerWindow === true
  const isWindow =
    current.tag === QuestionType.CHOOSE_ONE && current.isWindow === true

  let selectionAmount: number | null = null
  if (current.tag === QuestionType.CHOOSE_N || current.tag === QuestionType.CHOOSE_UP_TO_N) {
    selectionAmount = current.amount
  }

  return {
    rawQuestion: question,
    leafQuestion: current,
    leafTag: current.tag,
    labels,
    costs,
    sources,
    tooltips,
    promptCards: Array.from(new Set(promptCards)),
    flavorText,
    isPlayerWindow,
    isWindow,
    indexedChoices: extractLeafChoices(current),
    selectionAmount,
    isDedicatedScreen: DEDICATED_SCREEN_TAGS.has(current.tag),
    isStructuredPicker: STRUCTURED_PICKER_TAGS.has(current.tag),
  }
}

export function findInvestigatorIdForPlayer(game: Game, playerId: string): string | null {
  const inv =
    Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId) ??
    Object.values(game.otherInvestigators ?? {}).find((i) => i.playerId === playerId)
  return inv?.id ?? null
}

function findCardInHands(game: Game, id: string): { cardCode: string; ownerId: string } | null {
  const allInvestigators = [
    ...Object.values(game.investigators ?? {}),
    ...Object.values(game.otherInvestigators ?? {}),
  ]
  for (const inv of allInvestigators) {
    for (const card of inv.hand ?? []) {
      if (cardId(card) === id) {
        return { cardCode: toCardContents(card).cardCode, ownerId: inv.id }
      }
    }
  }
  return null
}

function findLocationOfEnemy(game: Game, enemyId: string): string | null {
  const enemy = game.enemies?.[enemyId]
  if (!enemy) return null
  if (enemy.placement?.tag === 'AtLocation' && typeof enemy.placement.contents === 'string') {
    return enemy.placement.contents
  }
  if (enemy.placement?.tag === 'AttachedToLocation' && typeof enemy.placement.contents === 'string') {
    return enemy.placement.contents
  }
  if (enemy.placement?.tag === 'InThreatArea' && typeof enemy.placement.contents === 'string') {
    return game.investigators?.[enemy.placement.contents]?.location ?? null
  }
  if (enemy.engagedInvestigators?.length) {
    const firstInv = game.investigators?.[enemy.engagedInvestigators[0]]
    if (firstInv?.location) return firstInv.location
  }
  for (const loc of Object.values(game.locations ?? {})) {
    if (loc.enemies?.includes(enemyId)) return loc.id
  }
  return null
}

function unwrapSourceLeaf(source: Source): Source {
  let current: Source = source
  let guard = 0
  while (guard < 10) {
    guard++
    switch (current.sourceTag) {
      case 'ProxySource':
        current = current.source
        break
      case 'IndexedSource':
        if (current.contents) {
          current = current.contents[1]
          break
        }
        return current
      case 'AbilitySource':
        current = current.contents[0]
        break
      case 'UseAbilitySource':
        current = current.contents[1]
        break
      case 'PaymentSource':
        current = current.contents
        break
      case 'BothSource':
        current = current.contents[0]
        break
      case 'TarotSource':
      case 'OtherSource':
        return current
    }
  }
  return current
}

export function resolveEntityByTagAndId(
  game: Game,
  tag: string,
  id: string,
  fallbackCardCode: string | null = null,
): EntityRef {
  const normalized = tag.replace(/(Source|Target)$/, '')

  if (normalized === 'Investigator') {
    const inv = game.investigators?.[id] ?? game.otherInvestigators?.[id]
    return {
      kind: 'investigator',
      id,
      cardCode: inv?.cardCode ?? fallbackCardCode,
      cardId: null,
      locationId: inv?.location ?? null,
      ownerInvestigatorId: inv?.id ?? id,
      engagedInvestigatorIds: [],
      inPlay: Boolean(inv),
      inHand: false,
      isGhost: !inv,
    }
  }

  if (normalized === 'Enemy' || normalized === 'EnemyAttack') {
    const enemy = game.enemies?.[id]
    return {
      kind: 'enemy',
      id,
      cardCode: enemy?.cardCode ?? fallbackCardCode,
      cardId: enemy?.cardId ?? null,
      locationId: enemy ? findLocationOfEnemy(game, id) : null,
      ownerInvestigatorId:
        enemy?.placement?.tag === 'InThreatArea' && typeof enemy.placement.contents === 'string'
          ? enemy.placement.contents
          : (enemy?.engagedInvestigators?.[0] ?? null),
      engagedInvestigatorIds: enemy?.engagedInvestigators ?? [],
      inPlay: Boolean(enemy),
      inHand: false,
      isGhost: !enemy,
    }
  }

  if (normalized === 'Location') {
    const loc = game.locations?.[id]
    return {
      kind: 'location',
      id,
      cardCode: loc?.cardCode ?? fallbackCardCode,
      cardId: loc?.cardId ?? null,
      locationId: loc?.id ?? null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(loc),
      inHand: false,
      isGhost: !loc,
    }
  }

  if (normalized === 'Asset') {
    const asset = game.assets?.[id]
    const inHandInfo = asset ? null : findCardInHands(game, id)
    return {
      kind: 'asset',
      id,
      cardCode: asset?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: asset?.cardId ?? (inHandInfo ? id : null),
      locationId:
        asset?.placement?.tag === 'AtLocation' && typeof asset.placement.contents === 'string'
          ? asset.placement.contents
          : null,
      ownerInvestigatorId: asset?.controller ?? asset?.owner ?? inHandInfo?.ownerId ?? null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(asset),
      inHand: Boolean(inHandInfo),
      isGhost: !asset && !inHandInfo,
    }
  }

  if (normalized === 'Event') {
    const event = game.events?.[id]
    const inHandInfo = event ? null : findCardInHands(game, id)
    const placementOwner =
      event &&
      (event.placement.tag === 'InPlayArea' || event.placement.tag === 'InThreatArea') &&
      typeof event.placement.contents === 'string'
        ? event.placement.contents
        : null
    return {
      kind: 'event',
      id,
      cardCode: event?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: event?.cardId ?? (inHandInfo ? id : null),
      locationId:
        event?.placement.tag === 'AtLocation' && typeof event.placement.contents === 'string'
          ? event.placement.contents
          : null,
      ownerInvestigatorId: placementOwner ?? inHandInfo?.ownerId ?? null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(event),
      inHand: Boolean(inHandInfo),
      isGhost: !event && !inHandInfo,
    }
  }

  if (normalized === 'Skill') {
    const skill = game.skills?.[id]
    const inHandInfo = skill ? null : findCardInHands(game, id)
    return {
      kind: 'skill',
      id,
      cardCode: skill?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: skill?.cardId ?? (inHandInfo ? id : null),
      locationId: null,
      ownerInvestigatorId: inHandInfo?.ownerId ?? null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(skill),
      inHand: Boolean(inHandInfo),
      isGhost: !skill && !inHandInfo,
    }
  }

  if (normalized === 'Treachery') {
    const treachery = game.treacheries?.[id]
    const inHandInfo = treachery ? null : findCardInHands(game, id)
    return {
      kind: 'treachery',
      id,
      cardCode: treachery?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: treachery?.cardId ?? (inHandInfo ? id : null),
      locationId:
        treachery?.placement?.tag === 'AttachedToLocation' &&
        typeof treachery.placement.contents === 'string'
          ? treachery.placement.contents
          : null,
      ownerInvestigatorId: treachery?.drawnBy ?? inHandInfo?.ownerId ?? null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(treachery),
      inHand: Boolean(inHandInfo),
      isGhost: !treachery && !inHandInfo,
    }
  }

  if (normalized === 'Act') {
    const act = game.acts?.[id]
    return {
      kind: 'act',
      id,
      cardCode: act ? act.id : fallbackCardCode,
      cardId: null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(act),
      inHand: false,
      isGhost: !act,
    }
  }

  if (normalized === 'Agenda') {
    const agenda = game.agendas?.[id]
    return {
      kind: 'agenda',
      id,
      cardCode: agenda ? agenda.id : fallbackCardCode,
      cardId: null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(agenda),
      inHand: false,
      isGhost: !agenda,
    }
  }

  if (normalized === 'Story') {
    const story = game.stories?.[id]
    return {
      kind: 'story',
      id,
      cardCode: story ? (story.flipped ? story.flippedArt : story.art) : fallbackCardCode,
      cardId: story?.cardId ?? null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(story),
      inHand: false,
      isGhost: !story,
    }
  }

  if (normalized === 'ScarletKey') {
    const sk = game.scarletKeys?.[id]
    return {
      kind: 'scarletKey',
      id,
      cardCode: sk ? sk.id : fallbackCardCode,
      cardId: sk?.cardId ?? null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(sk),
      inHand: false,
      isGhost: !sk,
    }
  }

  if (normalized === 'Concealed' || normalized === 'ConcealedCard') {
    const concealed = game.concealed?.[id]
    return {
      kind: 'concealed',
      id,
      cardCode: fallbackCardCode,
      cardId: null,
      locationId:
        concealed?.placement?.tag === 'AtLocation' && typeof concealed.placement.contents === 'string'
          ? concealed.placement.contents
          : null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(concealed),
      inHand: false,
      isGhost: !concealed,
    }
  }

  if (normalized === 'CardId' || normalized === 'Card' || normalized === 'CardCode') {
    const inHandInfo = findCardInHands(game, id)
    const rawCard = game.cards?.[id]
    const resolvedCode =
      inHandInfo?.cardCode ??
      (rawCard ? toCardContents(rawCard).cardCode : null) ??
      (normalized === 'CardCode' ? id : fallbackCardCode)
    return {
      kind: 'card',
      id,
      cardCode: resolvedCode,
      cardId: id,
      locationId: null,
      ownerInvestigatorId: inHandInfo?.ownerId ?? null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(rawCard),
      inHand: Boolean(inHandInfo),
      isGhost: !rawCard && !inHandInfo,
    }
  }

  if (normalized === 'Scenario') {
    return {
      kind: 'scenario',
      id,
      cardCode: game.scenario?.id ?? fallbackCardCode,
      cardId: null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: Boolean(game.scenario),
      inHand: false,
      isGhost: false,
    }
  }

  if (
    normalized === 'EncounterDeck' ||
    normalized === 'InvestigatorDeck' ||
    normalized === 'ScenarioDeck' ||
    normalized === 'ChaosBag' ||
    normalized === 'VictoryDisplay'
  ) {
    return {
      kind: 'scenario',
      id: normalized,
      cardCode: fallbackCardCode,
      cardId: null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: true,
      inHand: false,
      isGhost: false,
    }
  }

  // Universal UUID fallback: if an unfamiliar *Source/*Target tag carries a real in-play entity id
  // (e.g. EnemyAttackSource, AssetAbilitySource, TreacheryEffectSource), resolve it cleanly.
  if (id in (game.enemies ?? {})) return resolveEntityByTagAndId(game, 'EnemySource', id, fallbackCardCode)
  if (id in (game.treacheries ?? {})) return resolveEntityByTagAndId(game, 'TreacherySource', id, fallbackCardCode)
  if (id in (game.assets ?? {})) return resolveEntityByTagAndId(game, 'AssetSource', id, fallbackCardCode)
  if (id in (game.locations ?? {})) return resolveEntityByTagAndId(game, 'LocationSource', id, fallbackCardCode)
  if (id in (game.investigators ?? {}) || id in (game.otherInvestigators ?? {})) {
    return resolveEntityByTagAndId(game, 'InvestigatorSource', id, fallbackCardCode)
  }
  if (id in (game.events ?? {})) return resolveEntityByTagAndId(game, 'EventSource', id, fallbackCardCode)
  if (id in (game.skills ?? {})) return resolveEntityByTagAndId(game, 'SkillSource', id, fallbackCardCode)

  return {
    kind: 'unknown',
    id,
    cardCode: fallbackCardCode,
    cardId: null,
    locationId: null,
    ownerInvestigatorId: null,
    engagedInvestigatorIds: [],
    inPlay: false,
    inHand: false,
    isGhost: true,
  }
}

export function resolveSourceEntity(
  game: Game,
  source: Source | null | undefined,
  fallbackCardCode: string | null = null,
): EntityRef | null {
  if (!source) return null
  const leaf = unwrapSourceLeaf(source)
  if (leaf.sourceTag === 'TarotSource') {
    return {
      kind: 'tarot',
      id: leaf.contents.arcana,
      cardCode: fallbackCardCode,
      cardId: null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: true,
      inHand: false,
      isGhost: false,
    }
  }
  if (leaf.sourceTag === 'OtherSource') {
    if (leaf.tag === 'ScenarioSource') {
      return resolveEntityByTagAndId(game, 'ScenarioSource', leaf.contents ?? game.scenario?.id ?? 'scenario', fallbackCardCode)
    }
    if (typeof leaf.contents === 'string') {
      return resolveEntityByTagAndId(game, leaf.tag, leaf.contents, fallbackCardCode)
    }
    if (fallbackCardCode) {
      return {
        kind: 'unknown',
        id: leaf.tag,
        cardCode: fallbackCardCode,
        cardId: null,
        locationId: null,
        ownerInvestigatorId: null,
        engagedInvestigatorIds: [],
        inPlay: false,
        inHand: false,
        isGhost: true,
      }
    }
  }
  return null
}

export function resolveTargetEntity(game: Game, target: Target | null | undefined): EntityRef | null {
  if (!target) return null

  if (target.tag === 'LabeledTarget') {
    const innerTag = target.innerTag ?? 'UnknownTarget'
    if (typeof target.contents === 'string') {
      return resolveEntityByTagAndId(game, innerTag, target.contents)
    }
    return null
  }

  if (target.tag === 'BothTarget' && Array.isArray(target.contents) && target.contents.length > 0) {
    return resolveTargetEntity(game, target.contents[0])
  }

  if (target.tag === 'ChaosTokenTarget' && target.contents && typeof target.contents === 'object' && 'id' in target.contents) {
    return {
      kind: 'chaosToken',
      id: target.contents.id,
      cardCode: null,
      cardId: null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: true,
      inHand: false,
      isGhost: false,
    }
  }

  if (target.tag === 'ChaosTokenFaceTarget' && typeof target.contents === 'string') {
    return {
      kind: 'chaosToken',
      id: target.contents,
      cardCode: null,
      cardId: null,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: [],
      inPlay: true,
      inHand: false,
      isGhost: false,
    }
  }

  if (typeof target.contents === 'string') {
    return resolveEntityByTagAndId(game, target.tag, target.contents)
  }

  // Unit targets with no string contents (e.g. EncounterDeckTarget, ChaosBagTarget, VictoryDisplayTarget)
  if (
    target.tag === 'EncounterDeckTarget' ||
    target.tag === 'ChaosBagTarget' ||
    target.tag === 'VictoryDisplayTarget' ||
    target.tag === 'ScenarioTarget'
  ) {
    return resolveEntityByTagAndId(game, target.tag, target.tag.replace(/Target$/, ''))
  }

  return null
}

export function extractWindowTags(windows: AbilityLabelWindow[] | undefined): string[] {
  if (!Array.isArray(windows)) return []
  const tags: string[] = []
  for (const w of windows) {
    const tag = w?.windowType?.tag
    if (typeof tag === 'string' && tag.length > 0 && !tags.includes(tag)) {
      tags.push(tag)
    }
  }
  return tags
}
