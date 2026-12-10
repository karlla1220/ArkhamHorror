import { LEAD_ONLY_HEADERS } from './leadOnlyQuestions'
import { cardId, toCardContents } from '@/arkham/types/Card'
import type { Cost } from '@/arkham/types/Cost'
import type { FlavorText } from '@/arkham/types/FlavorText'
import { questionChoices, type Game } from '@/arkham/types/Game'
import type { AbilityLabelWindow, Message } from '@/arkham/types/Message'
import { QuestionType, type Question } from '@/arkham/types/Question'
import type { Source } from '@/arkham/types/Source'
import type { Target } from '@/arkham/types/Target'
import type { EntityKind, EntityRef, IndexedChoice, QuestionEnvelope } from './types'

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
 * Every `tag` nested in a message list (through `contents` / `message` / `messages`),
 * named as the backend source names it: a Haskell pattern synonym such as
 * `SkillTestResultOptions` is on the wire as `{tag:"SkillTestMessage", contents:{tag:"SkillTestResultOptions_"}}`,
 * and is listed here as `SkillTestResultOptions` (the wrapper itself is not listed).
 */
export function collectMessageTags(messages: unknown[] | undefined, maxDepth = 5): string[] {
  if (!Array.isArray(messages) || messages.length === 0) return []
  const tags: string[] = []
  const walk = (node: unknown, depth: number, wrapped = false) => {
    if (depth > maxDepth || node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1)
      return
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      const inner = obj.contents as { tag?: unknown } | null | undefined
      const isWrapper =
        typeof obj.tag === 'string' &&
        obj.tag.endsWith('Message') &&
        typeof inner === 'object' &&
        inner !== null &&
        !Array.isArray(inner) &&
        typeof inner.tag === 'string'
      if (isWrapper) {
        walk(inner, depth, true)
        return
      }
      if (typeof obj.tag === 'string') tags.push(wrapped ? obj.tag.replace(/_$/, '') : obj.tag)
      if ('contents' in obj) walk(obj.contents, depth + 1)
      if ('message' in obj) walk(obj.message, depth + 1)
      if ('messages' in obj) walk(obj.messages, depth + 1)
    }
  }
  walk(messages, 0)
  return tags
}

/**
 * Raw indexed choices of a leaf Question: `Game.ts`'s `questionChoices`, plus
 * `ChooseOneFromEach` / `PayCostQuestion` and any future question carrying `choices`.
 */
export function extractLeafChoices(leaf: Question): IndexedChoice[] {
  if (
    leaf.tag === QuestionType.PAY_COST_QUESTION ||
    leaf.tag === QuestionType.QUESTION_LABEL ||
    leaf.tag === QuestionType.QUESTION_WITH_SOURCE
  ) {
    return extractLeafChoices(leaf.question)
  }
  let messages = leaf.tag === QuestionType.CHOOSE_ONE_FROM_EACH ? leaf.choices : questionChoices(leaf)
  const fallback = (leaf as { choices?: unknown }).choices
  if (messages.length === 0 && Array.isArray(fallback)) messages = fallback as Message[]
  return messages.map((message, index) => ({ index, message }))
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
  let isLeadChoice = false

  let current: Question = question
  let guard = 0
  while (guard < 16) {
    guard++
    if (current.tag === QuestionType.QUESTION_LABEL) {
      if (current.label) labels.push(current.label)
      if (LEAD_ONLY_HEADERS.has(current.label)) isLeadChoice = true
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
    isLeadChoice,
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

function entityRef(kind: EntityKind, id: string, fields: Partial<EntityRef> = {}): EntityRef {
  return {
    kind,
    id,
    cardCode: null,
    cardId: null,
    locationId: null,
    engagedInvestigatorIds: [],
    inPlay: false,
    inHand: false,
    isGhost: false,
    ...fields,
  }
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
    return entityRef('investigator', id, {
      cardCode: inv?.cardCode ?? fallbackCardCode,
      locationId: inv?.location ?? null,
      inPlay: Boolean(inv),
      isGhost: !inv,
    })
  }

  if (normalized === 'Enemy' || normalized === 'EnemyAttack') {
    const enemy = game.enemies?.[id]
    return entityRef('enemy', id, {
      cardCode: enemy?.cardCode ?? fallbackCardCode,
      cardId: enemy?.cardId ?? null,
      locationId: enemy ? findLocationOfEnemy(game, id) : null,
      engagedInvestigatorIds: enemy?.engagedInvestigators ?? [],
      inPlay: Boolean(enemy),
      isGhost: !enemy,
    })
  }

  if (normalized === 'Location') {
    const loc = game.locations?.[id]
    return entityRef('location', id, {
      cardCode: loc?.cardCode ?? fallbackCardCode,
      cardId: loc?.cardId ?? null,
      locationId: loc?.id ?? null,
      inPlay: Boolean(loc),
      isGhost: !loc,
    })
  }

  if (normalized === 'Asset') {
    const asset = game.assets?.[id]
    const inHandInfo = asset ? null : findCardInHands(game, id)
    return entityRef('asset', id, {
      cardCode: asset?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: asset?.cardId ?? (inHandInfo ? id : null),
      locationId: 
        asset?.placement?.tag === 'AtLocation' && typeof asset.placement.contents === 'string'
          ? asset.placement.contents
          : null,
      inPlay: Boolean(asset),
      inHand: Boolean(inHandInfo),
      isGhost: !asset && !inHandInfo,
    })
  }

  if (normalized === 'Event') {
    const event = game.events?.[id]
    const inHandInfo = event ? null : findCardInHands(game, id)
    return entityRef('event', id, {
      cardCode: event?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: event?.cardId ?? (inHandInfo ? id : null),
      locationId: 
        event?.placement.tag === 'AtLocation' && typeof event.placement.contents === 'string'
          ? event.placement.contents
          : null,
      inPlay: Boolean(event),
      inHand: Boolean(inHandInfo),
      isGhost: !event && !inHandInfo,
    })
  }

  if (normalized === 'Skill') {
    const skill = game.skills?.[id]
    const inHandInfo = skill ? null : findCardInHands(game, id)
    return entityRef('skill', id, {
      cardCode: skill?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: skill?.cardId ?? (inHandInfo ? id : null),
      inPlay: Boolean(skill),
      inHand: Boolean(inHandInfo),
      isGhost: !skill && !inHandInfo,
    })
  }

  if (normalized === 'Treachery') {
    const treachery = game.treacheries?.[id]
    const inHandInfo = treachery ? null : findCardInHands(game, id)
    return entityRef('treachery', id, {
      cardCode: treachery?.cardCode ?? inHandInfo?.cardCode ?? fallbackCardCode,
      cardId: treachery?.cardId ?? (inHandInfo ? id : null),
      locationId: treachery?.placement?.tag === 'AttachedToLocation' &&
        typeof treachery.placement.contents === 'string'
          ? treachery.placement.contents
          : null,
      inPlay: Boolean(treachery),
      inHand: Boolean(inHandInfo),
      isGhost: !treachery && !inHandInfo,
    })
  }

  if (normalized === 'Act') {
    const act = game.acts?.[id]
    return entityRef('act', id, {
      cardCode: act ? act.id : fallbackCardCode,
      inPlay: Boolean(act),
      isGhost: !act,
    })
  }

  if (normalized === 'Agenda') {
    const agenda = game.agendas?.[id]
    return entityRef('agenda', id, {
      cardCode: agenda ? agenda.id : fallbackCardCode,
      inPlay: Boolean(agenda),
      isGhost: !agenda,
    })
  }

  if (normalized === 'Story') {
    const story = game.stories?.[id]
    return entityRef('story', id, {
      cardCode: story ? (story.flipped ? story.flippedArt : story.art) : fallbackCardCode,
      cardId: story?.cardId ?? null,
      inPlay: Boolean(story),
      isGhost: !story,
    })
  }

  if (normalized === 'ScarletKey') {
    const sk = game.scarletKeys?.[id]
    return entityRef('scarletKey', id, {
      cardCode: sk ? sk.id : fallbackCardCode,
      cardId: sk?.cardId ?? null,
      inPlay: Boolean(sk),
      isGhost: !sk,
    })
  }

  if (normalized === 'Concealed' || normalized === 'ConcealedCard') {
    const concealed = game.concealed?.[id]
    return entityRef('concealed', id, {
      cardCode: fallbackCardCode,
      locationId: 
        concealed?.placement?.tag === 'AtLocation' && typeof concealed.placement.contents === 'string'
          ? concealed.placement.contents
          : null,
      inPlay: Boolean(concealed),
      isGhost: !concealed,
    })
  }

  if (normalized === 'CardId' || normalized === 'Card' || normalized === 'CardCode') {
    const inHandInfo = findCardInHands(game, id)
    const rawCard = game.cards?.[id]
    const resolvedCode =
      inHandInfo?.cardCode ??
      (rawCard ? toCardContents(rawCard).cardCode : null) ??
      (normalized === 'CardCode' ? id : fallbackCardCode)
    return entityRef('card', id, {
      cardCode: resolvedCode,
      cardId: id,
      inPlay: Boolean(rawCard),
      inHand: Boolean(inHandInfo),
      isGhost: !rawCard && !inHandInfo,
    })
  }

  if (normalized === 'Scenario') {
    return entityRef('scenario', id, {
      cardCode: game.scenario?.id ?? fallbackCardCode,
      inPlay: Boolean(game.scenario),
    })
  }

  if (
    normalized === 'EncounterDeck' ||
    normalized === 'InvestigatorDeck' ||
    normalized === 'ScenarioDeck' ||
    normalized === 'ChaosBag' ||
    normalized === 'VictoryDisplay'
  ) {
    return entityRef('scenario', normalized, {
      cardCode: fallbackCardCode,
      inPlay: true,
    })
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

  return entityRef('unknown', id, {
    cardCode: fallbackCardCode,
    isGhost: true,
  })
}

export function resolveSourceEntity(
  game: Game,
  source: Source | null | undefined,
  fallbackCardCode: string | null = null,
): EntityRef | null {
  if (!source) return null
  const leaf = unwrapSourceLeaf(source)
  if (leaf.sourceTag === 'TarotSource') {
    return entityRef('tarot', leaf.contents.arcana, {
      cardCode: fallbackCardCode,
      inPlay: true,
    })
  }
  if (leaf.sourceTag === 'OtherSource') {
    if (leaf.tag === 'ScenarioSource') {
      return resolveEntityByTagAndId(game, 'ScenarioSource', leaf.contents ?? game.scenario?.id ?? 'scenario', fallbackCardCode)
    }
    if (typeof leaf.contents === 'string') {
      return resolveEntityByTagAndId(game, leaf.tag, leaf.contents, fallbackCardCode)
    }
    if (fallbackCardCode) {
      return entityRef('unknown', leaf.tag, {
        cardCode: fallbackCardCode,
        isGhost: true,
      })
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
    return entityRef('chaosToken', target.contents.id, { inPlay: true })
  }

  if (target.tag === 'ChaosTokenFaceTarget' && typeof target.contents === 'string') {
    return entityRef('chaosToken', target.contents, { inPlay: true })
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
