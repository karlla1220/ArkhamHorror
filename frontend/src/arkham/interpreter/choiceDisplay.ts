import { actCode, agendaCode, cardArt, cardImage, investigatorPortrait, portraitImage, portraitThumb, thumbOf } from '@/arkham/cardImages'
import { formatCost } from '@/arkham/cost'
import { useIconSvg } from '@/arkham/useIcons'
import { localizeEngineText } from '@/arkham/engineText'
import type { AbilityLimit } from '@/arkham/types/Ability'
import type { Cost } from '@/arkham/types/Cost'
import { formatContent, replaceArkhamDbText, replaceIcons } from '@/arkham/helpers'
import { handleI18n } from '@/arkham/i18n'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import {
  MessageType,
  type AbilityLabel,
  type CardLabel,
  type ChaosTokenLabel,
  type ConnectionLabel,
  type CostLabel,
  type Done,
  type Info,
  type InvalidLabel,
  type Label,
  type Message,
  type PortraitLabel,
  type SkillLabel,
  type SkillLabelWithLabel,
  type TarotLabel,
  type TooltipLabel,
} from '@/arkham/types/Message'
import type { ArkhamDBCard } from '@/stores/dbCards'
import { localizeEnemyActionLabel } from './enemyActionLabel'
import { backArt } from './entityFace'
import { collectMessageTags, playsCard } from './protocolEnvelope'
import type { ActionCategory, EntityRef, InterpretedChoice } from './types'

type TranslateFn = (key: string, params?: Record<string, unknown>) => string

export interface CardLookup {
  dbCardsIndex: Map<string, ArkhamDBCard>
  dbCardsByRealName?: Map<string, ArkhamDBCard | null>
  getDbCard?: (code: string) => ArkhamDBCard | null
}

export function normalizeCardCode(code: string | null | undefined): string | null {
  if (!code) return null
  return code.replace(/^c/, '')
}

/** A back with no record of its own borrows its front's (buildCardIndex): what the back prints is under `back_*`. */
export const isBorrowedBack = (code: string, record: ArkhamDBCard) =>
  code.endsWith('b') && record.code !== code

export function lookupCardName(
  dbCards: CardLookup | null | undefined,
  cardCode: string | null | undefined,
  fallback?: string,
): string {
  const norm = normalizeCardCode(cardCode)
  if (norm && dbCards) {
    const rec =
      dbCards.getDbCard?.(norm) ??
      dbCards.dbCardsIndex?.get(norm) ??
      dbCards.dbCardsIndex?.get(norm.replace(/b$/, ''))
    if (rec?.name) return (isBorrowedBack(norm, rec) && rec.back_name) || rec.name
  }
  return fallback ?? norm ?? ''
}

const SCENARIO_TARGET_KEYS: Record<string, string> = {
  EncounterDeck: 'hud.scenarioTargets.EncounterDeck',
  InvestigatorDeck: 'hud.scenarioTargets.InvestigatorDeck',
  ScenarioDeck: 'hud.scenarioTargets.ScenarioDeck',
  ChaosBag: 'gameBar.chaosBag',
  VictoryDisplay: 'scenario.victoryDisplay',
}

// Translation with a fallback for keys a locale has not filled in yet.
function tryT(
  t: TranslateFn,
  key: string,
  fallback: string,
  params?: Record<string, unknown>,
): string {
  const out = params ? t(key, params) : t(key)
  return out && out !== key ? out : fallback
}

export function resolveEntityDisplayName(
  game: Game,
  dbCards: CardLookup | null | undefined,
  ref: EntityRef | null | undefined,
  t: TranslateFn,
): string {
  if (!ref) return ''
  if (ref.kind === 'investigator') {
    const inv = game.investigators?.[ref.id] ?? game.otherInvestigators?.[ref.id]
    if (inv?.name?.title) return localizedInvestigatorName(inv.name.title)
  }
  if (ref.kind === 'scenario') {
    const key = SCENARIO_TARGET_KEYS[ref.id]
    if (key) {
      return tryT(t, key, ref.id)
    }
  }
  // The face the state shows names it (entityFace): an unrevealed place by its back, its front
  // not known yet; an act out of play by the side it was resolved on.
  if (ref.face === 'back') {
    const back = faceCard(dbCards, ref)?.back_name
    if (back) return back
  }
  const byCode = lookupCardName(dbCards, ref.cardCode)
  if (byCode) return byCode
  return ref.id
}

export function resolveEntityArtId(
  game: Game,
  ref: EntityRef | null | undefined,
): string | null {
  if (!ref?.cardCode) return null
  // An act or agenda in play draws its exact side (four-sided acts, side d reusing b's art).
  const act = ref.kind === 'act' ? game.acts?.[ref.id] : undefined
  if (act) return actCode(act)
  const agenda = ref.kind === 'agenda' ? game.agendas?.[ref.id] : undefined
  if (agenda) return agendaCode(agenda)
  if (ref.face === 'front') return cardArt(ref.cardCode)
  switch (ref.kind) {
    case 'story': {
      const story = game.stories?.[ref.id]
      return story?.flippedArt ? cardArt(story.flippedArt) : backArt('enemy', ref.cardCode)
    }
    case 'location':
    case 'enemy':
    case 'asset':
    case 'act':
    case 'agenda':
      return backArt(ref.kind, ref.cardCode)
    default:
      return cardArt(ref.cardCode)
  }
}

export function resolveEntityThumbnailUrl(
  game: Game,
  ref: EntityRef | null | undefined,
  px?: number, // drawn long side in CSS px: a sized copy (thumbOf / portraitThumb) instead of the full image
): string | null {
  if (!ref) return null
  if (ref.kind === 'investigator') {
    if (game.investigators?.[ref.id]) return investigatorPortrait(game, ref.id, '', px)
    const code = game.otherInvestigators?.[ref.id]?.cardCode ?? ref.cardCode
    if (code) return px ? portraitThumb(code, '', px) : portraitImage(code)
  }
  const artId = resolveEntityArtId(game, ref)
  if (!artId) return null
  return px ? thumbOf(cardImage(artId), px) : cardImage(artId)
}

export function resolveEntityOverlayImageId(
  game: Game,
  ref: EntityRef | null | undefined,
): string | undefined {
  return resolveEntityArtId(game, ref) ?? undefined
}

export function formatAbilityTooltipHtml(
  tooltip: string | null | undefined,
  t: TranslateFn,
): string | null {
  if (!tooltip) return null
  const localized = tooltip.startsWith('$')
    ? handleI18n(tooltip, t)
    : localizeEngineText(tooltip)
  // A key with no message comes back as itself; say nothing rather than print it.
  if (tooltip.startsWith('$') && tooltip.slice(1).startsWith(localized)) return null
  return replaceIcons(localized).replace(/_([^_]*)_/g, '<b>$1</b>')
}

export function formatChoiceTitle(
  choice: InterpretedChoice,
  game: Game,
  dbCards: CardLookup | null | undefined,
  t: TranslateFn,
): string {
  const { message } = choice

  if (message.tag === MessageType.FIGHT_LABEL || message.tag === MessageType.FIGHT_LABEL_WITH_SKILL) {
    const enemyName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    return enemyName
      ? tryT(t, 'hud.actions.basicFightTarget', `Basic Fight — ${enemyName}`, { name: enemyName })
      : tryT(t, 'hud.actions.basicFight', 'Basic Fight')
  }

  if (message.tag === MessageType.EVADE_LABEL || message.tag === MessageType.EVADE_LABEL_WITH_SKILL) {
    const enemyName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    return enemyName
      ? tryT(t, 'hud.actions.basicEvadeTarget', `Basic Evade — ${enemyName}`, { name: enemyName })
      : tryT(t, 'hud.actions.basicEvade', 'Basic Evade')
  }

  if (message.tag === MessageType.ENGAGE_LABEL) {
    const enemyName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    const engagedIds = choice.targetRef?.engagedInvestigatorIds ?? []
    if (engagedIds.length > 0) {
      const hostInv = game.investigators?.[engagedIds[0]]
      const hostName = hostInv?.name?.title ? localizedInvestigatorName(hostInv.name.title) : ''
      if (hostName) {
        return tryT(
          t,
          'hud.actions.engageFromHost',
          `Engage ${enemyName} (from ${hostName})`,
          { name: enemyName, host: hostName },
        )
      }
    }
    return tryT(
      t,
      'hud.actions.engageTarget',
      `Engage ${enemyName}`,
      { name: enemyName },
    )
  }

  if (message.tag === MessageType.ABILITY_LABEL) {
    const sourceName = resolveEntityDisplayName(game, dbCards, choice.sourceRef, t)
    if (choice.isBasic) {
      if (choice.actionCategory === 'investigate') {
        return sourceName
          ? tryT(t, 'hud.actions.basicInvestigateTarget', `Basic Investigate — ${sourceName}`, { name: sourceName })
          : tryT(t, 'hud.actions.basicInvestigate', 'Basic Investigate')
      }
      if (choice.actionCategory === 'move') {
        return sourceName
          ? tryT(t, 'hud.actions.moveToTarget', `Move to ${sourceName}`, { name: sourceName })
          : tryT(t, 'hud.actions.move', 'Move')
      }
    }
    if (sourceName) return sourceName
  }

  // A portrait names the investigator it shows, like a target label does.
  if (message.tag === MessageType.TARGET_LABEL || message.tag === MessageType.PORTRAIT_LABEL) {
    const targetName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    if (targetName) return targetName
    if (choice.labelHint) return choice.labelHint
  }

  if (message.tag === MessageType.COMPONENT_LABEL || message.tag === MessageType.AUXILIARY_COMPONENT_LABEL) {
    if (choice.actionCategory === 'draw') {
      return tryT(t, 'hud.actions.drawCard', 'Draw Card')
    }
    if (choice.actionCategory === 'resource') {
      return tryT(t, 'hud.actions.takeResource', 'Take Resource')
    }
    const targetName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    // A damage assignment offers each target once per token kind: say which.
    const token = 'tokenType' in message.component ? message.component.tokenType : null
    const kind =
      token === 'DamageToken' ? tryT(t, 'choice.damage', 'Damage')
      : token === 'HorrorToken'
        ? message.tag === MessageType.AUXILIARY_COMPONENT_LABEL ? tryT(t, 'choice.horrorAll', 'All remaining horror') : tryT(t, 'choice.horror', 'Horror')
        : null
    if (targetName && kind) return `${targetName} · ${kind}`
    return targetName || (choice.labelHint ?? message.tag)
  }

  // A skill to test with: its word, not the engine's SkillCombat (the mirror read it raw).
  if (message.tag === MessageType.SKILL_LABEL) {
    const skill = message.skillType.replace(/^Skill/, '').toLowerCase()
    return `${tryT(t, 'gameUi.use', 'Use')} · ${tryT(t, `log.icon.${skill}`, skill)}`
  }

  // A chaos bag pick: what the picked tokens will be (cancelled, ignored, resolved). A step
  // that does not say (ChooseMatchChoice) reads only 선택: never guess the strategy.
  if (message.tag === MessageType.TOKEN_GROUP_CHOICE) {
    if (!('tokenStrategy' in message.step)) return tryT(t, 'gameUi.choose', 'Choose')
    const strategy = message.step.tokenStrategy
    const verb = strategy === 'CancelChoice' ? 'Cancel' : strategy === 'IgnoreChoice' ? 'Ignore' : 'Resolve'
    return tryT(t, `gameUi.chooseTokensTo${verb}`, `Choose tokens to ${verb.toLowerCase()}`, { count: 1 })
  }

  if (message.tag === MessageType.SKIP_TRIGGERS_BUTTON) {
    return tryT(t, 'investigator.skipTriggers', 'Skip Triggers')
  }

  if (message.tag === MessageType.END_TURN_BUTTON) {
    return tryT(t, 'investigator.endTurn', 'End turn')
  }

  if (message.tag === MessageType.DONE) {
    return formatContent(message.label.startsWith('$') ? handleI18n(message.label, t) : localizeEngineText(message.label))
  }

  if (choice.labelHint) {
    if (message.tag === MessageType.LABEL || message.tag === MessageType.TOOLTIP_LABEL) {
      const enemyAction = localizeEnemyActionLabel(choice.labelHint, game, dbCards, t)
      if (enemyAction) return enemyAction.title
    }
    return choice.labelHint.startsWith('$')
      ? handleI18n(choice.labelHint, t)
      : localizeEngineText(choice.labelHint)
  }

  return message.tag
}

/** The verb a choice does, for the `동사 · 대상` wording of every choice row (AGENTS.md,
 * Screen rules): a commit or a take-back, a hand card's play, an ability's action, 사용 for
 * an ability that is no action. Null for a basic action, whose title already starts with its
 * verb (hud.actions.*Target), and for a choice that does nothing of its own (a target pick). */
const ENEMY_BASIC: ReadonlySet<ActionCategory> = new Set(['fight', 'evade', 'engage', 'parley'])

export function choiceVerb(
  c: InterpretedChoice,
  t: TranslateFn,
  te: (key: string) => boolean,
): string | null {
  if (c.kind === 'commit') return t('hud.skillTest.commit')
  if (c.kind === 'uncommit') return t('hud.skillTest.uncommit')
  if (c.targetRef?.inHand && c.actions.includes('Play')) return t('hud.cardSheet.play')
  // A card played from elsewhere: the deck's revealed top card, a discard pile, a search.
  if (c.message.tag === MessageType.TARGET_LABEL && playsCard(collectMessageTags(c.message.messages, 1))) return t('hud.cardSheet.play')
  // A hand card the mulligan sets aside: the card view's button says so (the grid shows the card).
  if (c.message.tag === MessageType.TARGET_LABEL && collectMessageTags(c.message.messages).some((tag) => tag.startsWith('InvestigatorMulligan'))) {
    return t('hud.target.mulliganRedraw')
  }
  if (!c.ability) return null
  // A basic action on an enemy reads as its action (전투 · 구울 사제): its title is the enemy alone,
  // so its two buttons (fight, evade) read the same without it.
  if (c.isBasic) return c.actionCategory && ENEMY_BASIC.has(c.actionCategory) ? actionCategoryLabel(c.actionCategory, t) : null
  if (!c.actionCategory || c.actions.length === 0) return t('Use')
  const primary = c.actions.find((a) => a !== 'Activate') ?? c.actions[0]
  return te(primary) ? t(primary) : null
}

/** A choice row's `(비용)` (AGENTS.md, Screen rules: Text choices), from the ability's own
 * structured Cost: each action as an action icon, as the card prints it, the rest in words.
 * HTML (icons). Null when there is nothing to pay. */
export function choiceCostHtml(cost: Cost | null | undefined, t: TranslateFn): string | null {
  if (!cost) return null
  const parts = cost.tag === 'Costs' ? (cost as { contents: Cost[] }).contents : [cost]
  const actions = parts.reduce((n, c) => n + (c.tag === 'ActionCost' ? Number((c as { contents: number }).contents) || 0 : 0), 0)
  const rest = parts.filter((c) => c.tag !== 'ActionCost').map((c) => useCostHtml(c, t) ?? replaceIcons(formatCost(c, t))).filter(Boolean)
  const html = [replaceIcons('{action}'.repeat(actions)), ...rest].filter(Boolean)
  return html.length > 0 ? html.join(t('label.cost.separator')) : null
}

// A use spent (탄약 1) as its icon and count, for the kinds that have an icon; else null (words).
function useCostHtml(c: Cost, t: TranslateFn): string | null {
  if (c.tag !== 'UseCost' && c.tag !== 'EventUseCost') return null
  const [, token, count] = (c as unknown as { contents: [unknown, string, number] }).contents
  const icon = useIconSvg(token, t(`token.${token}`))
  return icon ? `${icon}${t('label.cost.useIconCount', { count: Number(count) || 0 })}` : null
}

/** A use token's tag beside a row's title (탄약 4): its icon and count, or its word and count. HTML. */
export function useTokenTagHtml(token: string, count: number, t: TranslateFn): string {
  const label = t(`token.${token}`)
  return useIconSvg(token, label) ? `${useIconSvg(token, label)}${count}` : `${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')} ${count}`
}

/** How often an ability may be used, from the backend's AbilityLimit (`차례당 1회`). Null for a
 * limit kind this locale has no words for: never guess the period. */
export function choiceLimitText(limit: AbilityLimit | null | undefined, t: TranslateFn, te: (key: string) => boolean): string | null {
  if (!limit) return null
  const key = `hud.picker.limitPer.${limit.per}`
  return te(key) ? t(key, { count: limit.count }) : null
}

/** The card that gave this ability, when it is not the card the ability sits on (an act's
 * “➤: 후퇴.” on a location): the backend names the granting card in `ability.cardCode`. */
export function choiceGrantedBy(c: InterpretedChoice, dbCards: CardLookup | null | undefined): string | null {
  const granter = normalizeCardCode(c.ability?.cardCode)
  const own = normalizeCardCode(c.sourceRef?.cardCode)
  if (!granter || !own || granter === own || c.isBasic) return null
  return lookupCardName(dbCards, granter) || null
}

/** A choice row's `(비용)` from its ability, HTML: discarding the card itself (Knife's second
 * attack) reads "이 카드 버리기", not the generic "discard a target". Null for no cost. */
export function choiceRowCostHtml(c: InterpretedChoice, t: TranslateFn): string | null {
  const cost = (c.ability?.type as { cost?: Cost } | undefined)?.cost
  return cost ? choiceCostHtml(discardingSelf(cost, c.sourceRef?.id), t) : null
}

function discardingSelf(cost: Cost, sourceId: string | undefined): Cost {
  const node = cost as { tag?: string; contents?: unknown }
  if (node.tag === 'Costs' && Array.isArray(node.contents)) {
    return { ...node, contents: node.contents.map((c) => discardingSelf(c as Cost, sourceId)) } as Cost
  }
  if (node.tag === 'DiscardCost' && sourceId && JSON.stringify(node.contents ?? null).includes(`"${sourceId}"`)) {
    return { tag: 'LabeledCost', contents: ['$hud.picker.discardThis', node] } as unknown as Cost
  }
  return cost
}

/** The tags beside a row's title, HTML: how often the ability may be used, then the uses left on
 * its card (Ammo, Charge, Secret, Supply), which tell two copies of a card apart. */
export function choiceRowTagsHtml(c: InterpretedChoice, game: Game, t: TranslateFn, te: (key: string) => boolean): string[] {
  const limit = choiceLimitText(c.ability?.limit, t, te)
  const tokens = c.sourceRef?.kind === 'asset' ? game.assets?.[c.sourceRef.id]?.tokens : null
  const uses = (['Ammo', 'Charge', 'Secret', 'Supply'] as const).flatMap((key) => {
    const count = tokens?.[key]
    return typeof count === 'number' && count > 0 ? [useTokenTagHtml(key, count, t)] : []
  })
  return [...(limit ? [limit] : []), ...uses]
}

/** A basic test's numbers from state, for its row and its card-view button: 힘 4 vs 전투 2 · 기본 피해 1,
 * 민첩 2 vs 회피 2, 지식 3 vs 장막값 2 · 단서 1. Null for any other choice or a value the state lacks. */
export function basicTestHint(c: InterpretedChoice, game: Game, investigatorId: string | null | undefined, t: TranslateFn): string | null {
  const inv = investigatorId ? game.investigators?.[investigatorId] : null
  if (!c.isBasic || !inv) return null
  const enemyId = c.targetRef?.kind === 'enemy' ? c.targetRef.id : c.sourceRef?.kind === 'enemy' ? c.sourceRef.id : null
  const enemy = enemyId ? game.enemies?.[enemyId] : null
  if (c.actionCategory === 'fight' && enemy && enemy.modifiedFight !== null) {
    return `${t('hud.picker.combatVsEnemy', { skillValue: inv.modifiedCombat ?? inv.combat, fight: enemy.modifiedFight })} · ${t('hud.picker.basicDeal1')}`
  }
  if (c.actionCategory === 'evade' && enemy && enemy.modifiedEvade !== null) {
    return t('hud.picker.agilityVsEnemy', { skillValue: inv.modifiedAgility ?? inv.agility, evade: enemy.modifiedEvade })
  }
  const loc = c.actionCategory === 'investigate' ? game.locations?.[inv.location] : null
  const shroud = loc ? (loc.modifiedShroud ?? loc.shroud) : null
  if (loc && shroud !== null && shroud !== undefined) {
    return t('hud.picker.investigateHint', { skillValue: inv.modifiedIntellect ?? inv.intellect, shroud, clues: loc.tokens?.Clue ?? 0 })
  }
  return null
}

const ownerOf = (a: { controller: string | null; owner: string | null } | undefined) => a?.controller ?? a?.owner ?? null

/** An asset target's controller, when the pick holds assets of more than one investigator (Reality
 * Acid reaches everyone's at the location): then every asset row says whose it is, the asker's own
 * too, as 내 카드. Null when all the assets are one investigator's, and for any other target. An asset left at a
 * location with no controller (Dexter Drake's elder sign reaches those) goes by its owner. */
export function choiceOwnerName(c: InterpretedChoice, choices: InterpretedChoice[], game: Game, investigatorId: string | null, t: TranslateFn): string | null {
  const controllerOf = (x: InterpretedChoice) => (x.targetRef?.kind === 'asset' ? ownerOf(game.assets?.[x.targetRef.id]) : null)
  const controller = controllerOf(c)
  const owners = new Set(choices.map(controllerOf).filter((o) => o !== null))
  if (!controller || owners.size < 2) return null
  if (controller === investigatorId) return t('hud.target.controlledByYou')
  const inv = game.investigators?.[controller]
  return inv ? t('hud.target.controlledBy', { name: localizedInvestigatorName(inv.name.title) }) : null
}

/** A choice row's title, `동사 · 대상`: the same words on the action menu, the card sheet,
 * the generic choice screen and the trigger lists. */
export function choiceRowTitle(
  c: InterpretedChoice,
  game: Game,
  dbCards: CardLookup | null | undefined,
  t: TranslateFn,
  te: (key: string) => boolean,
): string {
  const base = formatChoiceTitle(c, game, dbCards, t)
  const verb = choiceVerb(c, t, te)
  return verb && !base.startsWith(verb) ? `${verb} · ${base}` : base
}

export function formatChoiceDescriptionHtml(
  choice: InterpretedChoice,
  t: TranslateFn,
  dbCards?: CardLookup | null,
): string | null {
  const tooltip =
    choice.ability?.tooltip ??
    (choice.message.tag === MessageType.EFFECT_ACTION_BUTTON || choice.message.tag === MessageType.TOOLTIP_LABEL
      ? choice.message.tooltip
      : null)
  const tooltipHtml = formatAbilityTooltipHtml(tooltip, t)
  if (tooltipHtml) return tooltipHtml
  if (choice.isFallback && choice.fallbackReason) {
    return choice.fallbackReason
  }
  // An investigator's own buttons (end turn, skip triggers...) are not their card's ability.
  if (choice.sourceRef?.kind === 'investigator' && !choice.ability) return null
  // A basic action (investigate, move) is every location's, not its card's: the card's text
  // would read as the card's own ability beside it (배우 휴게실's ➤ 조사).
  if (choice.isBasic) return null
  // No engine tooltip: show the source card's translated text instead of nothing, narrowed
  // to the paragraphs of this ability's kind (an attached 영혼의 고문's ➤, not its 폭로).
  // An ability another card grants (act 2b's “강제 - 이 장소에서 나간 후…” on a location) names
  // the granting card in its cardCode: read that card, back included, not the location's own text.
  const own = normalizeCardCode(choice.sourceRef?.cardCode)
  const granter = normalizeCardCode(choice.ability?.cardCode)
  // Compared whole: a trailing letter is not always a side (03047a/b/c are three versions of 이방인).
  const granted = granter && own && granter !== own
  // The source's own text is on the face the state shows (entityFace); a granting card is not
  // an entity here, so both its faces are read.
  const card = granted ? dbCards?.getDbCard?.(granter) : faceCard(dbCards, choice.sourceRef)
  const text = granted ? [card?.text, card?.back_text].filter(Boolean).join('\n')
    // A two-sided card seen from its back reads its back alone, as the card view does (useCardText).
    : choice.sourceRef?.face === 'back' ? (card?.double_sided ? card.back_text : card?.back_text ?? card?.text)
    : card?.text
  return text ? replaceArkhamDbText(abilityParagraphs(text, choice, Boolean(granted), t).join(' · ')) : null
}

/** What an ability's paragraph opens with on a card, by its kind; a constant ability has no mark. */
const ABILITY_MARKS: Readonly<Record<string, RegExp>> = {
  action: /^\[action\]/,
  fast: /^\[(?:free|fast)\]/, // newer cards print [fast]
  reaction: /^\[reaction\]/,
  forced: /^(?:\([^)]*\)\s*)?<b>\s*(?:강제|Forced)\s*<\/b>/,
}

/** The paragraph of a card's text (ArkhamDB markup) this ability is: of those that open with its
 *  mark, the one its number names (the backend numbers abilities as printed). Every paragraph of
 *  its kind when the number does not settle it, all of them when none has its mark. */
function abilityParagraphs(text: string, choice: InterpretedChoice, granted: boolean, t: TranslateFn): string[] {
  const paragraphs = text.split(/\n+/)
  const kind = choice.kind === 'action' ? 'action' : choice.triggerKind
  const marked = (p: string) => Object.keys(ABILITY_MARKS).find((k) => ABILITY_MARKS[k].test(p.trim())) ?? 'constant'
  const own = paragraphs.filter((p) => marked(p) === kind)
  if (own.length === 0) return paragraphs
  // A place's resign is always number 99 (locationResignAction), and the others may be numbered
  // with or without it (탐사대 야영지's second is 2, 입구's is 1): it is told by its word instead.
  const resigns = (p: string) => p.includes(`<b>${t('Resign')}`)
  const isResign = choice.actions?.includes('Resign') ?? false
  const same = own.filter((p) => kind !== 'action' || resigns(p) === isResign)
  if (same.length === 1) return same
  // Forced abilities are not always numbered as printed (버티 머스그레이브), and a granting card's
  // text is both its faces: neither is picked by number.
  if (kind === 'forced' || granted) return own
  const numbered = paragraphs.filter((p) => marked(p) !== 'constant')[(choice.ability?.index ?? 0) - 1]
  return same.includes(numbered) ? [numbered] : own
}

function faceCard(dbCards: CardLookup | null | undefined, ref: EntityRef | null | undefined): ArkhamDBCard | null {
  const code = normalizeCardCode(ref?.cardCode)
  return (code ? dbCards?.getDbCard?.(code) ?? dbCards?.dbCardsIndex?.get(code) : null) ?? null
}

/** A card's forced ability out of its whole text (paragraphs joined by ' · ', as
 *  formatChoiceDescriptionHtml gives it without an engine tooltip): what follows the forced
 *  keyword in each paragraph that opens with one of `words` ('강제 -', 'Forced -', keeping a
 *  '(Night) ' before it), else the forced ability the card grants in quotes (“… gains: “<b>Forced</b>
 *  - …””), else the text unchanged. */
export function forcedParagraphsHtml(html: string, words: string[]): string {
  const kw = `(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`
  const lead = new RegExp(`^\\s*(?:<b>)?\\s*(\\([^)]*\\)\\s*)?${kw}\\s*(?:</b>)?\\s*[-–—:]\\s*`)
  const forced = html.split(' · ').filter((p) => lead.test(p)).map((p) => p.replace(lead, '$1'))
  if (forced.length > 0) return forced.join('<br>')
  // Up to the closing quote: ” or a " that is no tag attribute's (=" opens one, "> closes one).
  const granted = new RegExp(`<b>\\s*${kw}\\s*</b>\\s*[-–—]\\s*(.+?)\\s*(?:”|(?<!=)"(?!>)|$)`, 'g')
  const quoted = [...html.matchAll(granted)].map((m) => m[1])
  return quoted.length > 0 ? quoted.join('<br>') : html
}

export function formatWindowTag(tag: string, t: TranslateFn): string {
  return tryT(t, `hud.windows.${tag}`, tag.replace(/([a-z])([A-Z])/g, '$1 $2'))
}

const ACTION_CATEGORY_KEYS: Record<ActionCategory, string> = {
  investigate: 'Investigate',
  move: 'hud.actions.move',
  fight: 'Fight',
  evade: 'Evade',
  engage: 'Engage',
  parley: 'Parley',
  explore: 'Explore',
  resign: 'Resign',
  draw: 'hud.actions.draw',
  resource: 'hud.actions.resource',
  playCard: 'hud.actions.playCard',
  cardAbility: 'hud.actions.cardAbility',
  endTurn: 'investigator.endTurn',
}

export function actionCategoryLabel(category: ActionCategory, t: TranslateFn): string {
  // English's "Investigate" translates to itself, which tryT reads as missing: the key is the word then.
  const key = ACTION_CATEGORY_KEYS[category]
  return tryT(t, key, key.includes('.') ? category : key)
}

/** How the generic choice screen draws a choice, by its message: a grid of its own
 *  (info, card, portrait, chaosToken, tarot, connection), the footer (done), a kind of
 *  button in the option list, or the entity button (named and thumbnailed from its refs). */
export type ChoiceForm =
  | { form: 'info'; message: Info }
  | { form: 'card'; message: CardLabel }
  | { form: 'portrait'; message: PortraitLabel }
  | { form: 'chaosToken'; message: ChaosTokenLabel }
  | { form: 'tarot'; message: TarotLabel }
  | { form: 'connection'; message: ConnectionLabel }
  | { form: 'done'; message: Done }
  | { form: 'label'; message: Label }
  | { form: 'tooltip'; message: TooltipLabel }
  | { form: 'cost'; message: CostLabel }
  | { form: 'invalid'; message: InvalidLabel }
  | { form: 'skill'; message: SkillLabel }
  | { form: 'skillWithLabel'; message: SkillLabelWithLabel }
  | { form: 'ability'; message: AbilityLabel }
  | { form: 'entity' }

/** Every Message tag's form, so a new variant fails typecheck instead of disappearing. */
export function choiceForm(message: Message): ChoiceForm {
  switch (message.tag) {
    case MessageType.INFO: return { form: 'info', message }
    case MessageType.CARD_LABEL: return { form: 'card', message }
    case MessageType.PORTRAIT_LABEL: return { form: 'portrait', message }
    case MessageType.CHAOS_TOKEN_LABEL: return { form: 'chaosToken', message }
    case MessageType.TAROT_LABEL: return { form: 'tarot', message }
    case MessageType.CONNECTION_LABEL: return { form: 'connection', message }
    case MessageType.DONE: return { form: 'done', message }
    case MessageType.LABEL: return { form: 'label', message }
    case MessageType.TOOLTIP_LABEL: return { form: 'tooltip', message }
    case MessageType.COST_LABEL: return { form: 'cost', message }
    case MessageType.INVALID_LABEL: return { form: 'invalid', message }
    case MessageType.SKILL_LABEL: return { form: 'skill', message }
    case MessageType.SKILL_LABEL_WITH_LABEL: return { form: 'skillWithLabel', message }
    case MessageType.ABILITY_LABEL: return { form: 'ability', message }
    case MessageType.TARGET_LABEL:
    case MessageType.KEY_LABEL:
    case MessageType.GRID_LABEL:
    case MessageType.COMPONENT_LABEL:
    case MessageType.AUXILIARY_COMPONENT_LABEL:
    case MessageType.FIGHT_LABEL:
    case MessageType.FIGHT_LABEL_WITH_SKILL:
    case MessageType.EVADE_LABEL:
    case MessageType.EVADE_LABEL_WITH_SKILL:
    case MessageType.ENGAGE_LABEL:
    case MessageType.END_TURN_BUTTON:
    case MessageType.START_SKILL_TEST_BUTTON:
    case MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON:
    case MessageType.SKIP_TRIGGERS_BUTTON:
    case MessageType.TOKEN_GROUP_CHOICE:
    case MessageType.EFFECT_ACTION_BUTTON:
    case MessageType.CARD_PILE:
    case MessageType.SCENARIO_LABEL:
      return { form: 'entity' }
    default: {
      const _exhaustive: never = message
      void _exhaustive
      return { form: 'entity' }
    }
  }
}
