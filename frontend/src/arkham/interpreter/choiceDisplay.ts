import { actCode, agendaCode, cardArt, cardImage, investigatorPortrait, portraitImage } from '@/arkham/cardImages'
import { localizeEngineText } from '@/arkham/engineText'
import { formatContent, replaceIcons } from '@/arkham/helpers'
import { handleI18n } from '@/arkham/i18n'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { MessageType } from '@/arkham/types/Message'
import type { ArkhamDBCard } from '@/stores/dbCards'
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
    if (rec?.name) return rec.name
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
  const byCode = lookupCardName(dbCards, ref.cardCode)
  if (byCode) return byCode
  return ref.id
}

function resolveEntityArtId(
  game: Game,
  ref: EntityRef | null | undefined,
): string | null {
  if (!ref?.cardCode) return null
  if (ref.kind === 'location') {
    const loc = game.locations?.[ref.id]
    return cardArt(ref.cardCode, loc?.revealed === false ? 'b' : '')
  }
  if (ref.kind === 'agenda') {
    const agenda = game.agendas?.[ref.id]
    if (agenda) return agendaCode(agenda, agenda.flipped || agenda.sequence?.side?.toLowerCase() === 'b')
    return cardArt(ref.cardCode)
  }
  if (ref.kind === 'act') {
    const act = game.acts?.[ref.id]
    return act ? actCode(act) : cardArt(ref.cardCode)
  }
  if (ref.kind === 'story') {
    const story = game.stories?.[ref.id]
    if (story?.flipped) {
      return story.flippedArt ? cardArt(story.flippedArt) : cardArt(ref.cardCode.replace(/a$/, ''), 'b')
    }
    return cardArt(ref.cardCode)
  }
  if (ref.kind === 'enemy') {
    const enemy = game.enemies?.[ref.id]
    if (enemy?.flipped) {
      return cardArt(ref.cardCode.replace(/a$/, ''), 'b')
    }
    return cardArt(ref.cardCode)
  }
  if (ref.kind === 'asset') {
    const asset = game.assets?.[ref.id]
    if (asset?.flipped) {
      return cardArt(ref.cardCode.replace(/a$/, ''), 'b')
    }
    return cardArt(ref.cardCode)
  }
  return cardArt(ref.cardCode)
}

export function resolveEntityThumbnailUrl(
  game: Game,
  ref: EntityRef | null | undefined,
): string | null {
  if (!ref) return null
  if (ref.kind === 'investigator') {
    if (game.investigators?.[ref.id]) return investigatorPortrait(game, ref.id)
    const code = game.otherInvestigators?.[ref.id]?.cardCode ?? ref.cardCode
    if (code) return portraitImage(code)
  }
  const artId = resolveEntityArtId(game, ref)
  return artId ? cardImage(artId) : null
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

  if (message.tag === MessageType.TARGET_LABEL) {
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
    return targetName || (choice.labelHint ?? message.tag)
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
      const trimmed = choice.labelHint.trim()
      const dmg = trimmed.match(/^Damage\s+(.+)$/)
      if (dmg) {
        const enemyName = resolveEnemyNameByHint(dmg[1], game, dbCards)
        return tryT(t, 'hud.skillTest.damageEnemyLabel', `Damage ${enemyName}`, { name: enemyName })
      }
      const evd = trimmed.match(/^Evade\s+(.+)$/)
      if (evd) {
        const enemyName = resolveEnemyNameByHint(evd[1], game, dbCards)
        return tryT(t, 'hud.skillTest.evadeEnemyLabel', `Evade ${enemyName}`, { name: enemyName })
      }
    }
    return choice.labelHint.startsWith('$')
      ? handleI18n(choice.labelHint, t)
      : localizeEngineText(choice.labelHint)
  }

  return message.tag
}

function resolveEnemyNameByHint(
  rawName: string,
  game: Game,
  dbCards: CardLookup | null | undefined,
): string {
  const stTarget = game.skillTest?.target
  if (stTarget?.tag === 'EnemyTarget' && typeof stTarget.contents === 'string') {
    const enemy = game.enemies?.[stTarget.contents]
    if (enemy) return lookupCardName(dbCards, enemy.cardCode, rawName)
  }
  const byRealName = dbCards?.dbCardsByRealName?.get?.(rawName.trim())
  if (byRealName?.name) return byRealName.name
  return rawName
}

export function formatChoiceDescriptionHtml(
  choice: InterpretedChoice,
  t: TranslateFn,
): string | null {
  if (choice.ability?.tooltip) {
    return formatAbilityTooltipHtml(choice.ability.tooltip, t)
  }
  if (choice.message.tag === MessageType.EFFECT_ACTION_BUTTON && choice.message.tooltip) {
    return formatAbilityTooltipHtml(choice.message.tooltip, t)
  }
  if (choice.message.tag === MessageType.TOOLTIP_LABEL && choice.message.tooltip) {
    return formatAbilityTooltipHtml(choice.message.tooltip, t)
  }
  if (choice.isFallback && choice.fallbackReason) {
    return choice.fallbackReason
  }
  return null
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
  return tryT(t, ACTION_CATEGORY_KEYS[category], category)
}
