import { cardArt, cardImage } from '@/arkham/cardImages'
import { localizeEngineText } from '@/arkham/engineText'
import { handleEmbeddedI18n, parseInput } from '@/arkham/i18n'
import { chaosTokenImage, type TokenFace } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import { MessageType, type Message } from '@/arkham/types/Message'
import { QuestionType } from '@/arkham/types/Question'
import type { useDbCardStore } from '@/stores/dbCards'
import { lookupCardName } from './choiceDisplay'
import type { ActionHubViewModel, InterpretedChoice } from './types'

type TranslateFn = (key: string, params?: Record<string, unknown>) => string

export type SkillTestResultOrderKind =
  | 'fight'
  | 'evade'
  | 'investigate'
  | 'card'
  | 'token'
  | 'effect'

export interface SkillTestResultOrderItem {
  index: number
  title: string
  subtitle: string | null
  kind: SkillTestResultOrderKind
  kindLabel: string
  thumbnailUrl: string | null
  overlayImageId: string | null
  highlightIds: string[]
}

export interface SkillTestResultOrderPrompt {
  title: string
  hint: string
  totalCount: number
  autoResolvesLast: boolean
  items: SkillTestResultOrderItem[]
}

const TOKEN_NAME_TO_FACE: Record<string, TokenFace> = {
  Skull: 'Skull',
  '{skull}': 'Skull',
  Cultist: 'Cultist',
  '{cultist}': 'Cultist',
  Tablet: 'Tablet',
  '{tablet}': 'Tablet',
  'Elder Thing': 'ElderThing',
  ElderThing: 'ElderThing',
  '{elderThing}': 'ElderThing',
  'Auto Fail': 'AutoFail',
  AutoFail: 'AutoFail',
  '{autoFail}': 'AutoFail',
  'Elder Sign': 'ElderSign',
  ElderSign: 'ElderSign',
  '{elderSign}': 'ElderSign',
  Bless: 'BlessToken',
  '{bless}': 'BlessToken',
  Curse: 'CurseToken',
  '{curse}': 'CurseToken',
  Frost: 'FrostToken',
  '{frost}': 'FrostToken',
}

function collectMessageTags(messages: unknown[] | undefined): string[] {
  if (!Array.isArray(messages) || messages.length === 0) return []
  const tags: string[] = []
  const walk = (node: unknown, depth: number) => {
    if (depth > 5 || node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1)
      return
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      if (typeof obj.tag === 'string') tags.push(obj.tag)
      if ('contents' in obj) walk(obj.contents, depth + 1)
      if ('message' in obj) walk(obj.message, depth + 1)
      if ('messages' in obj) walk(obj.messages, depth + 1)
    }
  }
  walk(messages, 0)
  return tags
}

function findDrawCardsAmount(messages: unknown[] | undefined): number | null {
  if (!Array.isArray(messages)) return null
  let found: number | null = null
  const walk = (node: unknown, depth: number) => {
    if (found !== null || depth > 5 || node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1)
      return
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      if (typeof obj.cardDrawAmount === 'number') {
        found = obj.cardDrawAmount
        return
      }
      if (obj.tag === 'DrawCards' || obj.tag === 'DoDrawCards') {
        if (typeof obj.contents === 'object' && obj.contents !== null) {
          walk(obj.contents, depth + 1)
        }
        if (found === null) found = 1
        return
      }
      if ('contents' in obj) walk(obj.contents, depth + 1)
    }
  }
  walk(messages, 0)
  return found
}

function findEnemyIdInMessages(messages: unknown[] | undefined): string | null {
  if (!Array.isArray(messages)) return null
  let enemyId: string | null = null
  const walk = (node: unknown, depth: number) => {
    if (enemyId !== null || depth > 6 || node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1)
      return
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      if (obj.tag === 'EnemyTarget' && typeof obj.contents === 'string') {
        enemyId = obj.contents
        return
      }
      if ('contents' in obj) walk(obj.contents, depth + 1)
    }
  }
  walk(messages, 0)
  return enemyId
}

function cleanCardTextSnippet(rawText: string | undefined): string | null {
  if (!rawText) return null
  const normalized = rawText
    .replace(/<[^>]+>/g, '')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (!normalized) return null
  // Pick the sentence referencing test success/failure if present, else the first sentence.
  const sentences = normalized.split(/(?<=[.!?。])\s+/)
  const relevant =
    sentences.find((s) =>
      /성공|실패|뽑|피해|단서|자원|회피|회복|succeed|fail|draw|damage|clue|resource|evade/i.test(s),
    ) ?? sentences[0]
  if (relevant.length <= 76) return relevant
  return `${relevant.slice(0, 75).trimEnd()}…`
}

function resolveEnemyMatch(
  rawEnemyName: string,
  messages: unknown[] | undefined,
  game: Game,
  dbCards: ReturnType<typeof useDbCardStore>,
): { enemyId: string | null; cardCode: string | null; localizedName: string } {
  const fromMessages = findEnemyIdInMessages(messages)
  if (fromMessages && game.enemies?.[fromMessages]) {
    const enemy = game.enemies[fromMessages]
    return {
      enemyId: enemy.id,
      cardCode: enemy.cardCode,
      localizedName: lookupCardName(dbCards, enemy.cardCode, rawEnemyName),
    }
  }

  const stTarget = game.skillTest?.target
  if (stTarget?.tag === 'EnemyTarget' && typeof stTarget.contents === 'string') {
    const enemy = game.enemies?.[stTarget.contents]
    if (enemy) {
      return {
        enemyId: enemy.id,
        cardCode: enemy.cardCode,
        localizedName: lookupCardName(dbCards, enemy.cardCode, rawEnemyName),
      }
    }
  }

  const trimmed = rawEnemyName.trim().toLowerCase()
  for (const enemy of Object.values(game.enemies ?? {})) {
    const cleanCode = enemy.cardCode.replace(/^c/, '')
    const record = dbCards.getDbCard(cleanCode)
    if (
      record &&
      (record.real_name?.toLowerCase() === trimmed || record.name?.toLowerCase() === trimmed)
    ) {
      return {
        enemyId: enemy.id,
        cardCode: enemy.cardCode,
        localizedName: record.name || rawEnemyName,
      }
    }
  }

  const byRealName = dbCards.dbCardsByRealName?.get?.(rawEnemyName.trim())
  if (byRealName) {
    return {
      enemyId: null,
      cardCode: byRealName.code,
      localizedName: byRealName.name || rawEnemyName,
    }
  }

  return {
    enemyId: null,
    cardCode: null,
    localizedName: rawEnemyName,
  }
}

export interface LocalizedEnemyActionLabel {
  title: string
  kind: 'fight' | 'evade'
  enemyId: string | null
  cardCode: string | null
}

/**
 * Localizes raw engine Fight/Evade ST.7 result labels (`"Damage Ravenous Ghoul"`,
 * `"Evade Ghoul Priest"`) using the live enemy entity & localized ArkhamDB card name.
 */
export function localizeEnemyActionLabel(
  rawLabel: string,
  game: Game,
  dbCards: ReturnType<typeof useDbCardStore>,
  t: TranslateFn,
  messages?: unknown[],
): LocalizedEnemyActionLabel | null {
  const trimmed = rawLabel.trim()
  const dmgMatch = trimmed.match(/^Damage\s+(.+)$/)
  if (dmgMatch) {
    const resolved = resolveEnemyMatch(dmgMatch[1], messages, game, dbCards)
    return {
      title: t('hud.skillTest.damageEnemyLabel', { name: resolved.localizedName }),
      kind: 'fight',
      enemyId: resolved.enemyId,
      cardCode: resolved.cardCode,
    }
  }
  const evadeMatch = trimmed.match(/^Evade\s+(.+)$/)
  if (evadeMatch) {
    const resolved = resolveEnemyMatch(evadeMatch[1], messages, game, dbCards)
    return {
      title: t('hud.skillTest.evadeEnemyLabel', { name: resolved.localizedName }),
      kind: 'evade',
      enemyId: resolved.enemyId,
      cardCode: resolved.cardCode,
    }
  }
  return null
}

function inferSubtitleFromMessages(
  messages: unknown[] | undefined,
  t: TranslateFn,
): string | null {
  const tags = collectMessageTags(messages)
  if (tags.length === 0) return null
  if (tags.includes('DrawCards') || tags.includes('DoDrawCards')) {
    const count = findDrawCardsAmount(messages) ?? 1
    return t('hud.skillTest.resultOrderSub.drawCards', { count })
  }
  if (tags.includes('DiscoverClues')) return t('hud.skillTest.resultOrderSub.discoverClues')
  if (
    tags.includes('DealDamage') ||
    tags.includes('EnemyDamage') ||
    tags.includes('NonAttackDamageEffect')
  ) {
    return t('hud.skillTest.resultOrderSub.dealDamage')
  }
  if (tags.includes('TakeResources') || tags.includes('GainResources')) {
    return t('hud.skillTest.resultOrderSub.gainResources')
  }
  if (
    tags.includes('HealDamage') ||
    tags.includes('HealHorror') ||
    tags.includes('HealDamageDelayed') ||
    tags.includes('HealHorrorDelayed')
  ) {
    return t('hud.skillTest.resultOrderSub.heal')
  }
  if (tags.includes('Move') || tags.includes('MoveTo') || tags.includes('MoveUntil')) {
    return t('hud.skillTest.resultOrderSub.move')
  }
  if (tags.includes('Exhaust')) return t('hud.skillTest.resultOrderSub.exhaust')
  if (tags.includes('ReturnToHand')) return t('hud.skillTest.resultOrderSub.returnToHand')
  if (tags.includes('InvestigatorAssignDamage') || tags.includes('AssignDamage')) {
    return t('hud.skillTest.resultOrderSub.assignDamage')
  }
  return null
}

function isSkillTestResultOrderMessage(msg: Message): boolean {
  if (msg.tag !== MessageType.LABEL && msg.tag !== MessageType.TOOLTIP_LABEL) return false
  const tags = collectMessageTags(msg.messages)
  return tags.includes('SkillTestResultOptions') || tags.includes('SkillTestResultOptions_')
}

function looksLikeResultOptionLabel(label: string): boolean {
  const trimmed = label.trim()
  if (/^(Damage|Evade)\s+.+/.test(trimmed)) return true
  if (trimmed.includes('discoverClueAt')) return true
  if (/^\$name\b/.test(trimmed) && trimmed.includes('__name=')) return true
  if (trimmed in TOKEN_NAME_TO_FACE) return true
  return false
}

function buildResultOrderItem(
  choice: InterpretedChoice,
  game: Game,
  dbCards: ReturnType<typeof useDbCardStore>,
  t: TranslateFn,
): SkillTestResultOrderItem | null {
  const msg = choice.message
  if (msg.tag !== MessageType.LABEL && msg.tag !== MessageType.TOOLTIP_LABEL) {
    return null
  }
  const rawLabel = msg.label
  const rawMessages = msg.messages

  // 1. Enemy Fight/Evade original skill test result option
  const enemyAction = localizeEnemyActionLabel(rawLabel, game, dbCards, t, rawMessages)
  if (enemyAction) {
    const isFight = enemyAction.kind === 'fight'
    return {
      index: choice.index,
      title: enemyAction.title,
      subtitle: isFight
        ? t('hud.skillTest.resultOrderSub.fightDamage')
        : t('hud.skillTest.resultOrderSub.evadeEnemy'),
      kind: enemyAction.kind,
      kindLabel: t(`hud.skillTest.resultOrderKind.${enemyAction.kind}`),
      thumbnailUrl: enemyAction.cardCode ? cardImage(enemyAction.cardCode) : null,
      overlayImageId: enemyAction.cardCode ? cardArt(enemyAction.cardCode) : null,
      highlightIds: enemyAction.enemyId ? [enemyAction.enemyId] : [],
    }
  }

  // 2. Chaos token result option (e.g. "Skull", "{skull}")
  const tokenFace = TOKEN_NAME_TO_FACE[rawLabel.trim()]
  if (tokenFace) {
    return {
      index: choice.index,
      title: localizeEngineText(rawLabel),
      subtitle: inferSubtitleFromMessages(rawMessages, t),
      kind: 'token',
      kindLabel: t('hud.skillTest.resultOrderKind.token'),
      thumbnailUrl: chaosTokenImage(tokenFace),
      overlayImageId: null,
      highlightIds: [],
    }
  }

  // 3. i18n card-backed option (`$name __name=s:"01091" ...` or `$label.discoverClueAt __name=s:"..."`)
  const localizedTitle = rawLabel.includes('$')
    ? handleEmbeddedI18n(rawLabel, t as (key: string, params: Record<string, unknown>) => string)
    : localizeEngineText(rawLabel)

  const parsed = rawLabel.trim().startsWith('$') ? parseInput(rawLabel) : null
  const cardCode =
    typeof parsed?.params?.__name === 'string'
      ? parsed.params.__name
      : typeof parsed?.params?.__iname === 'string'
        ? parsed.params.__iname
        : null

  const isInvestigate = parsed?.key?.includes('discoverClueAt') ?? false
  const cleanCode = cardCode ? cardCode.replace(/^c/, '') : null
  const dbRecord = cleanCode ? dbCards.getDbCard(cleanCode) : undefined
  const resolvedTitle =
    parsed?.key === 'name' && dbRecord?.name ? dbRecord.name : localizedTitle

  const msgSubtitle = inferSubtitleFromMessages(rawMessages, t)
  const tooltipSubtitle =
    msg.tag === MessageType.TOOLTIP_LABEL && msg.tooltip
      ? msg.tooltip.startsWith('$')
        ? handleEmbeddedI18n(msg.tooltip, t as (key: string, params: Record<string, unknown>) => string)
        : localizeEngineText(msg.tooltip)
      : null
  const cardTextSubtitle = !isInvestigate ? cleanCardTextSnippet(dbRecord?.text) : null

  const subtitle = isInvestigate
    ? t('hud.skillTest.resultOrderSub.investigateClue')
    : (msgSubtitle ?? tooltipSubtitle ?? cardTextSubtitle)

  const kind: SkillTestResultOrderKind = isInvestigate
    ? 'investigate'
    : cardCode
      ? 'card'
      : 'effect'

  return {
    index: choice.index,
    title: resolvedTitle,
    subtitle,
    kind,
    kindLabel: t(`hud.skillTest.resultOrderKind.${kind}`),
    thumbnailUrl: cardCode ? cardImage(cardCode) : null,
    overlayImageId: cardCode ? cardArt(cardCode) : null,
    highlightIds: [],
  }
}

/**
 * Detects ST.7 simultaneous Skill Test result resolution ordering prompts
 * (e.g. Fight damage vs Overpower draw, Investigate vs Deduction, or ChooseOneAtATime
 * after-skill-test effects) so SkillTestFocusModal can clearly explain that ALL
 * effects will resolve in order and auto-apply the final remaining one.
 */
export function findSkillTestResultOrder(
  game: Game,
  _playerId: string,
  hub: ActionHubViewModel,
  dbCards: ReturnType<typeof useDbCardStore>,
  t: TranslateFn,
): SkillTestResultOrderPrompt | null {
  const st = game.skillTest
  if (!st) return null

  const allChoices = hub.allChoices
  if (allChoices.length < 2) return null

  // Every choice must be a Label / TooltipLabel so we never hide an unrelated UI control.
  if (
    !allChoices.every(
      (c) =>
        (c.message.tag === MessageType.LABEL || c.message.tag === MessageType.TOOLTIP_LABEL) &&
        !c.isSkipOrDone,
    )
  ) {
    return null
  }

  const hasResultOptionsWireTag = allChoices.some((c) => isSkillTestResultOrderMessage(c.message))
  const isChooseOneAtATimeInResults =
    (hub.envelope?.leafTag === QuestionType.CHOOSE_ONE_AT_A_TIME ||
      hub.envelope?.leafTag === QuestionType.CHOOSE_ONE_AT_A_TIME_WITH_AUTO) &&
    (st.step === 'ApplySkillTestResultsStep' || game.skillTestResults !== null)
  const isImplicitResultOrderFallback =
    st.step === 'ApplySkillTestResultsStep' &&
    game.skillTestResults !== null &&
    !hub.promptTitle &&
    allChoices.some(
      (c) =>
        (c.message.tag === MessageType.LABEL || c.message.tag === MessageType.TOOLTIP_LABEL) &&
        looksLikeResultOptionLabel(c.message.label),
    )

  if (!hasResultOptionsWireTag && !isChooseOneAtATimeInResults && !isImplicitResultOrderFallback) {
    return null
  }

  const items: SkillTestResultOrderItem[] = []
  for (const choice of allChoices) {
    const built = buildResultOrderItem(choice, game, dbCards, t)
    if (!built) return null
    items.push(built)
  }

  const totalCount = items.length
  const autoResolvesLast = totalCount === 2

  return {
    title: t('hud.skillTest.resultOrderTitle'),
    hint: autoResolvesLast
      ? t('hud.skillTest.resultOrderHintTwo')
      : t('hud.skillTest.resultOrderHintMany'),
    totalCount,
    autoResolvesLast,
    items,
  }
}
