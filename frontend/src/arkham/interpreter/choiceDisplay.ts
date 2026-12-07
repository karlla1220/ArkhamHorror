import { cardArt, cardImage } from '@/arkham/cardImages'
import { localizeEngineText } from '@/arkham/engineText'
import { formatContent, imgsrc, replaceIcons } from '@/arkham/helpers'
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

function tryT(
  t: TranslateFn | undefined,
  key: string,
  fallback: string,
  params?: Record<string, unknown>,
): string {
  if (!t) return fallback
  const out = params ? t(key, params) : t(key)
  return out && out !== key ? out : fallback
}

export function resolveEntityDisplayName(
  game: Game,
  dbCards: CardLookup | null | undefined,
  ref: EntityRef | null | undefined,
  isKoOrT: boolean | TranslateFn = false,
): string {
  if (!ref) return ''
  const tFn = typeof isKoOrT === 'function' ? isKoOrT : undefined
  const isKo = typeof isKoOrT === 'boolean' ? isKoOrT : false
  if (ref.kind === 'investigator') {
    const inv = game.investigators?.[ref.id] ?? game.otherInvestigators?.[ref.id]
    if (inv?.name?.title) return localizedInvestigatorName(inv.name.title)
  }
  if (ref.kind === 'scenario') {
    const key = SCENARIO_TARGET_KEYS[ref.id]
    const enFallback: Record<string, string> = {
      EncounterDeck: 'Draw from Encounter Deck',
      InvestigatorDeck: 'Investigator Deck',
      ScenarioDeck: 'Scenario Deck',
      ChaosBag: 'Chaos Bag',
      VictoryDisplay: 'Victory Display',
    }
    const koFallback: Record<string, string> = {
      EncounterDeck: '조우 덱에서 카드 뽑기',
      InvestigatorDeck: '조사자 덱',
      ScenarioDeck: '시나리오 덱',
      ChaosBag: '혼돈 주머니',
      VictoryDisplay: '승점 더미',
    }
    if (key) {
      return tryT(tFn, key, (isKo ? koFallback : enFallback)[ref.id] ?? ref.id)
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
    if (agenda && (agenda.flipped || agenda.sequence?.side?.toLowerCase() === 'b')) {
      if (['c03276a', 'c03279a'].includes(agenda.id)) {
        return cardArt(agenda.id, 'b')
      }
      return cardArt(agenda.id.replace(/a$/, ''), 'b')
    }
    return cardArt(ref.cardCode)
  }
  if (ref.kind === 'act') {
    const act = game.acts?.[ref.id]
    if (act) {
      const side = act.sequence.side.toLowerCase().replace('a', '')
      const sidePart = act.id.endsWith(side) ? '' : side
      let newId = side === 'b' && act.id === 'c10607a' ? '10607' : act.id.replace(/^c/, '')
      if (sidePart === 'd') newId = newId.replace(/c$/, '')
      if (sidePart === 'f') newId = newId.replace(/e$/, '')
      if (sidePart === 'h') newId = newId.replace(/g$/, '')
      return cardArt(`${newId}${sidePart}`)
    }
    return cardArt(ref.cardCode)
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
    const inv = game.investigators?.[ref.id] ?? game.otherInvestigators?.[ref.id]
    const code = normalizeCardCode(inv?.cardCode ?? ref.cardCode)
    if (code) return imgsrc(`portraits/${code}.jpg`)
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
  isKo = false,
): string {
  const { message } = choice

  if (message.tag === MessageType.FIGHT_LABEL || message.tag === MessageType.FIGHT_LABEL_WITH_SKILL) {
    const enemyName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    return enemyName
      ? tryT(t, 'hud.actions.basicFightTarget', isKo ? `기본 전투 — ${enemyName}` : `Basic Fight — ${enemyName}`, { name: enemyName })
      : tryT(t, 'hud.actions.basicFight', isKo ? '기본 전투' : 'Basic Fight')
  }

  if (message.tag === MessageType.EVADE_LABEL || message.tag === MessageType.EVADE_LABEL_WITH_SKILL) {
    const enemyName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    return enemyName
      ? tryT(t, 'hud.actions.basicEvadeTarget', isKo ? `기본 회피 — ${enemyName}` : `Basic Evade — ${enemyName}`, { name: enemyName })
      : tryT(t, 'hud.actions.basicEvade', isKo ? '기본 회피' : 'Basic Evade')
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
          isKo ? `${enemyName} 교전 (${hostName}에게서 데려오기)` : `Engage ${enemyName} (from ${hostName})`,
          { name: enemyName, host: hostName },
        )
      }
    }
    return tryT(
      t,
      'hud.actions.engageTarget',
      isKo ? `${enemyName} 교전` : `Engage ${enemyName}`,
      { name: enemyName },
    )
  }

  if (message.tag === MessageType.ABILITY_LABEL) {
    const sourceName = resolveEntityDisplayName(game, dbCards, choice.sourceRef, t)
    if (choice.isBasic) {
      if (choice.actionCategory === 'investigate') {
        return sourceName
          ? tryT(t, 'hud.actions.basicInvestigateTarget', isKo ? `기본 조사 — ${sourceName}` : `Basic Investigate — ${sourceName}`, { name: sourceName })
          : tryT(t, 'hud.actions.basicInvestigate', isKo ? '기본 조사' : 'Basic Investigate')
      }
      if (choice.actionCategory === 'move') {
        return sourceName
          ? tryT(t, 'hud.actions.moveToTarget', isKo ? `${sourceName}(으)로 이동` : `Move to ${sourceName}`, { name: sourceName })
          : tryT(t, 'hud.actions.move', isKo ? '이동' : 'Move')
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
      return tryT(t, 'hud.actions.drawCard', isKo ? '카드 뽑기' : 'Draw Card')
    }
    if (choice.actionCategory === 'resource') {
      return tryT(t, 'hud.actions.takeResource', isKo ? '자원 획득' : 'Take Resource')
    }
    const targetName = resolveEntityDisplayName(game, dbCards, choice.targetRef, t)
    return targetName || (choice.labelHint ?? message.tag)
  }

  if (message.tag === MessageType.SKIP_TRIGGERS_BUTTON) {
    return tryT(t, 'investigator.skipTriggers', isKo ? '격발 건너뛰기' : 'Skip Triggers')
  }

  if (message.tag === MessageType.END_TURN_BUTTON) {
    return tryT(t, 'investigator.endTurn', isKo ? '차례 마치기' : 'End turn')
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
        return tryT(t, 'hud.skillTest.damageEnemyLabel', isKo ? `${enemyName}에게 피해 적용` : `Damage ${enemyName}`, { name: enemyName })
      }
      const evd = trimmed.match(/^Evade\s+(.+)$/)
      if (evd) {
        const enemyName = resolveEnemyNameByHint(evd[1], game, dbCards)
        return tryT(t, 'hud.skillTest.evadeEnemyLabel', isKo ? `${enemyName} 회피 적용` : `Evade ${enemyName}`, { name: enemyName })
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

const WINDOW_TAG_LABELS_KO: Record<string, string> = {
  EnemySpawns: '적 출현 시',
  EnemyAttacks: '적 공격 시',
  EnemyAttacked: '적 공격 후',
  EnemyDefeated: '적 처치 시',
  EnemyEngaged: '적 교전 시',
  EnemyEvaded: '적 회피 시',
  EnemyMoves: '적 이동 시',
  DrawCard: '카드 뽑기',
  DrawCards: '카드 뽑기',
  DrawEncounterCard: '조우 카드 뽑기',
  EnterLocation: '장소 진입',
  Leaving: '장소 이탈',
  MoveAction: '이동 행동',
  DiscoverClues: '단서 발견',
  DiscoveringLastClue: '마지막 단서 발견',
  PlayCard: '카드 플레이',
  SkillTestResult: '능력 테스트 결과',
  PassedSkillTest: '능력 테스트 성공',
  FailedSkillTest: '능력 테스트 실패',
  InitiateSkillTest: '능력 테스트 개시',
  RevealChaosToken: '혼돈 토큰 공개',
  TakeDamage: '피해 받음',
  TakeHorror: '공포 받음',
  DealtDamage: '피해 할당',
  DealtHorror: '공포 할당',
  TurnBegins: '차례 시작',
  TurnEnds: '차례 종료',
  PhaseBegins: '단계 시작',
  PhaseEnds: '단계 종료',
  FastPlayerWindow: '자유 격발 기회',
  NonFast: '반응 격발',
  AgendaAdvances: '주요 사건 진행',
  ActAdvances: '주요 목적 진행',
  RevealLocation: '장소 공개',
  SuccessfulInvestigation: '조사 성공',
  PerformAction: '행동 수행',
}

const WINDOW_TAG_LABELS_EN: Record<string, string> = {
  EnemySpawns: 'Enemy Spawns',
  EnemyAttacks: 'Enemy Attacks',
  EnemyAttacked: 'After Enemy Attack',
  EnemyDefeated: 'Enemy Defeated',
  EnemyEngaged: 'Enemy Engaged',
  EnemyEvaded: 'Enemy Evaded',
  EnemyMoves: 'Enemy Moves',
  DrawCard: 'Card Drawn',
  DrawCards: 'Cards Drawn',
  DrawEncounterCard: 'Encounter Drawn',
  EnterLocation: 'Enter Location',
  Leaving: 'Leave Location',
  MoveAction: 'Move Action',
  DiscoverClues: 'Clues Discovered',
  DiscoveringLastClue: 'Last Clue Discovered',
  PlayCard: 'Card Played',
  SkillTestResult: 'Skill Test Result',
  PassedSkillTest: 'Passed Skill Test',
  FailedSkillTest: 'Failed Skill Test',
  InitiateSkillTest: 'Skill Test Begins',
  RevealChaosToken: 'Chaos Token Revealed',
  TakeDamage: 'Take Damage',
  TakeHorror: 'Take Horror',
  DealtDamage: 'Damage Dealt',
  DealtHorror: 'Horror Dealt',
  TurnBegins: 'Turn Begins',
  TurnEnds: 'Turn Ends',
  PhaseBegins: 'Phase Begins',
  PhaseEnds: 'Phase Ends',
  FastPlayerWindow: 'Fast Window',
  NonFast: 'Reaction Window',
  AgendaAdvances: 'Agenda Advances',
  ActAdvances: 'Act Advances',
  RevealLocation: 'Location Revealed',
  SuccessfulInvestigation: 'Investigation Succeeded',
  PerformAction: 'Action Performed',
}

export function formatWindowTag(
  tag: string,
  isKoOrT: boolean | TranslateFn = false,
): string {
  const tFn = typeof isKoOrT === 'function' ? isKoOrT : undefined
  const isKo = typeof isKoOrT === 'boolean' ? isKoOrT : false
  const fallback =
    (isKo ? WINDOW_TAG_LABELS_KO[tag] : WINDOW_TAG_LABELS_EN[tag]) ??
    tag.replace(/([a-z])([A-Z])/g, '$1 $2')
  return tryT(tFn, `hud.windows.${tag}`, fallback)
}

export function actionCategoryLabel(
  category: ActionCategory,
  isKoOrT: boolean | TranslateFn = false,
): string {
  const tFn = typeof isKoOrT === 'function' ? isKoOrT : undefined
  const isKo = typeof isKoOrT === 'boolean' ? isKoOrT : false
  const existingKeys: Record<ActionCategory, string> = {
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
  const ko: Record<ActionCategory, string> = {
    investigate: '조사',
    move: '이동',
    fight: '전투',
    evade: '회피',
    engage: '교전',
    parley: '협상',
    explore: '탐사',
    resign: '후퇴',
    draw: '드로우',
    resource: '자원',
    playCard: '카드 사용',
    cardAbility: '특수 행동',
    endTurn: '차례 마치기',
  }
  const en: Record<ActionCategory, string> = {
    investigate: 'Investigate',
    move: 'Move',
    fight: 'Fight',
    evade: 'Evade',
    engage: 'Engage',
    parley: 'Parley',
    explore: 'Explore',
    resign: 'Resign',
    draw: 'Draw',
    resource: 'Resource',
    playCard: 'Play Card',
    cardAbility: 'Abilities',
    endTurn: 'End Turn',
  }
  return tryT(tFn, existingKeys[category], isKo ? ko[category] : en[category])
}
