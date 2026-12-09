<script lang="ts" setup>
import MinimizedPill from '@/arkham/components/MinimizedPill.vue'
import HybridCard from '@/arkham/components/HybridCard.vue'
import WideCardTile from '@/arkham/components/WideCardTile.vue'
import { computed, inject, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AbilityButton from '@/arkham/components/AbilityButton.vue'
import Card from '@/arkham/components/Card.vue'
import ChaosBagView from '@/arkham/components/ChaosBag.vue'
import CommittedSkills from '@/arkham/components/CommittedSkills.vue'
import ModifierChip from '@/arkham/components/ModifierChip.vue'
import Question from '@/arkham/components/Question.vue'
import Token from '@/arkham/components/Token.vue'
import { cardArt, portraitImage, sourceCardCode } from '@/arkham/cardImages'
import { isCollectionSearch } from '@/arkham/collectionSearch'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useToast } from '@/toasts'
import { useMenu } from '@/composable/menu'
import { useSettingsFocus } from '@/composable/settingsFocus'
import { useDebug } from '@/arkham/debug'
import { formatContent, imgsrc } from '@/arkham/helpers'
import {
  buildScenarioSymbolTokenReference,
  findAgendaActAdvance,
  findSkillTestResultOrder,
  resolvePromptHeader,
  type InterpretedChoice,
  type SkillTestResultOrderItem,
} from '@/arkham/interpreter'
import {
  formatChoiceDescriptionHtml,
  formatChoiceTitle,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { describeModifier } from '@/arkham/modifierDisplay'
import {
  storyCardChoiceRead as findStoryCardChoiceRead,
  storyCardRead as findStoryCardRead,
} from '@/arkham/storyCardRead'
import * as Cards from '@/arkham/types/Card'
import type { ChaosBag } from '@/arkham/types/ChaosBag'
import { chaosTokenImage, type TokenFace } from '@/arkham/types/ChaosToken'
import type { Enemy } from '@/arkham/types/Enemy'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import {
  MessageType,
  type AbilityLabel,
  type AbilityMessage,
  type Message,
  type StartSkillTestButton,
} from '@/arkham/types/Message'
import { cannotCommitCardsToWords, type Modifier } from '@/arkham/types/Modifier'
import {
  chaosTokenEffectParts,
  type SkillTest,
} from '@/arkham/types/SkillTest'
import { useDbCardStore } from '@/stores/dbCards'
import { skillTestCause } from '@/arkham/skillTestCause'
import { useSkillTestIntro } from '@/arkham/composables/useSkillTestIntro'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { asCardCode } from '@/arkham/types/Card'
import { cardImage } from '@/arkham/cardImages'
import { renderLogPart } from '@/arkham/logTranscript'
import type { LogEntry, LogPart } from '@/arkham/types/GameLog'
import { seatDoing, seatMirrorRows } from '@/arkham/seatWaiting'
import { agendaActChoice } from '@/arkham/leadChoice'
import { abilityUseKey } from '@/arkham/types/Investigator'
import { formatCost } from '@/arkham/cost'
import type { Ability } from '@/arkham/types/Ability'

const props = defineProps<{
  game: Game
  skillTest: SkillTest
  chaosBag: ChaosBag
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t, te } = useI18n()
const debug = useDebug()
const dbCards = useDbCardStore()
const { hub } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()

const solo = inject<Ref<boolean>>('solo')
const switchInvestigator = inject<((playerId: string) => void)>('switchInvestigator')
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

const minimized = ref(false)
const showSteps = ref(false)

const normalizeSkill = (skill: string) => {
  switch (skill) {
    case 'SkillWillpower':
      return 'willpower'
    case 'SkillIntellect':
      return 'intellect'
    case 'SkillCombat':
      return 'combat'
    case 'SkillAgility':
      return 'agility'
    default:
      return skill
  }
}

const skillNameLabel = (skill: string): string => {
  const keyMap: Record<string, string> = {
    willpower: 'log.icon.willpower',
    intellect: 'log.icon.intellect',
    combat: 'log.icon.combat',
    agility: 'log.icon.agility',
  }
  return keyMap[skill] ? t(keyMap[skill]) : skill
}

const skills = computed(() => props.skillTest.skills.map(normalizeSkill))
const skillTestResults = computed(() => props.game.skillTestResults)
const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))
const collectionSearch = computed(() => isCollectionSearch(props.game, props.playerId))

const testedInvestigator = computed(() => props.game.investigators[props.skillTest.investigator] ?? null)
const testedInvestigatorName = computed(() =>
  testedInvestigator.value?.name?.title
    ? localizedInvestigatorName(testedInvestigator.value.name.title)
    : '',
)

// Skip Triggers hides fast triggers unrelated to the test; say so, or the player hunts for them.
const { menuItems } = useMenu()
const { focusSetting } = useSettingsFocus()
const skipTriggersEnabled = computed(() =>
  Object.values(props.game.investigators).some(
    (i) => i.playerId === props.playerId && i.settings?.globalSettings?.ignoreUnrelatedSkillTestTriggers,
  ),
)
function openSkipTriggersSetting() {
  focusSetting('skipTriggers')
  menuItems.value?.find((e) => e.id === 'viewSettings')?.action()
}

const isSupportingOther = computed(() => {
  const activeInv = Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)
  return Boolean(activeInv && activeInv.id !== props.skillTest.investigator)
})

// A seat whose investigator is out (defeated or resigned) and has nothing to do in
// this test only watches it: a status pill, not a support screen it cannot use.
const watchingOnly = computed(() => {
  const mine = Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)
  return Boolean(mine && mine.id !== props.skillTest.investigator && (mine.defeated || mine.resigned) && choices.value.length === 0)
})
// The test is decided and another seat is assigning its damage or horror: step aside so
// the board (and the turn indicator's copy of that assignment) can be seen.
const othersAssigning = computed(
  () =>
    choices.value.length === 0 &&
    hub.value.seatQuestions.some((s) => !s.isCurrentPlayer && s.windowKind === 'damageAssignment'),
)
// This seat was asked something that is not the test's (an act's objective, a card's own
// prompt, a reaction to an enemy defeated): it is answered where it would be outside a
// test, with the test folded meanwhile.
const ownElsewhere = computed(
  () => choices.value.length > 0 && hub.value.activeFocusSurface !== 'skillTest' && !yieldedToNestedAction.value,
)
const asPill = computed(() => watchingOnly.value || othersAssigning.value || ownElsewhere.value)
// Still free to open it and look.
const watchExpanded = ref(false)
watch(() => props.skillTest.id, () => { watchExpanded.value = false })

const testTitle = computed(() => {
  if (watchingOnly.value) return t('hud.skillTest.watchTitle')
  if (isSupportingOther.value) {
    return t('hud.skillTest.supportTitle')
  }
  const skillNames = skills.value.map(skillNameLabel).join(' / ')
  if (skillNames) {
    return t('hud.skillTest.testTitle', { skills: skillNames })
  }
  return t('skillTestTitle')
})

const investigatorPortrait = computed(() => {
  const choice = choices.value.find(
    (c): c is StartSkillTestButton => c.tag === MessageType.START_SKILL_TEST_BUTTON,
  )
  const invId = choice ? choice.investigatorId : props.skillTest.investigator
  const player = props.game.investigators[invId]
  if (!player) return null
  const code =
    player.form?.tag === 'YithianForm' ||
    player.form?.tag === 'HomunculusForm' ||
    player.form?.tag === 'ShatteredForm'
      ? invId
      : player.cardCode
  return portraitImage(code)
})

// Co-located teammate switchers (Solo / multi-hand support commits).
// Only show seats that actually have pending choices/questions in this test window.
const supportSwitchSeats = computed(() => {
  if (!solo?.value || !switchInvestigator) return []
  return Object.values(props.game.investigators)
    .filter(
      (inv) =>
        inv.playerId !== props.playerId &&
        !inv.eliminated &&
        inv.playerId in props.game.question &&
        ArkhamGame.choices(props.game, inv.playerId).length > 0,
    )
    .map((inv) => ({
      playerId: inv.playerId,
      id: inv.id,
      name: localizedInvestigatorName(inv.name.title),
      portrait: portraitImage(inv.cardCode),
      hasQuestion: true,
    }))
})

const applyResultsAction = computed(() =>
  choices.value.findIndex((c) => c.tag === MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON),
)
const startSkillTestAction = computed(() =>
  choices.value.findIndex((c) => c.tag === MessageType.START_SKILL_TEST_BUTTON),
)

// Only true skill-test commit choices (Fast card plays are handled in PhaseAndReactionDock).
const committableHandChoices = computed(() => hub.value.skillTestCommitChoices)
const committedCards = computed(() => props.skillTest.committedCards)

const committedCardIdSet = computed(() => {
  const ids = new Set<string>()
  for (const c of committedCards.value) {
    ids.add(Cards.toCardContents(c).id)
  }
  return ids
})

function isUncommitChoice(item: (typeof committableHandChoices.value)[number]): boolean {
  if (
    item.message.tag === 'TargetLabel' &&
    Array.isArray(item.message.messages) &&
    item.message.messages.some(
      (m) => typeof m === 'object' && m !== null && (m as { tag?: unknown }).tag === 'SkillTestUncommitCard',
    )
  ) {
    return true
  }
  const refId = item.targetRef?.cardId ?? item.targetRef?.id ?? null
  return Boolean(refId && committedCardIdSet.value.has(refId))
}

const uncommitChoices = computed(() => committableHandChoices.value.filter(isUncommitChoice))
const availableCommitChoices = computed(() =>
  committableHandChoices.value.filter((item) => !isUncommitChoice(item)),
)

// Single Focus Surface rule: hide SkillTest modal while Revelation/DrawSpotlight (`uiLock`),
// StorySpotlight, DamageSoakModal, card reveal, or a dedicated screen owns focus.
const hasStorySpotlight = computed(() =>
  Boolean(
    findStoryCardRead(props.game, props.playerId) ||
      findStoryCardChoiceRead(props.game, props.playerId) ||
      findAgendaActAdvance(props.game, props.playerId),
  ),
)
// Once a resolved test has handed over to damage/horror assignment, coming back
// to it for the moment before it ends is only a flash. Stay away unless this seat
// still has something to choose in it (an "after the test" reaction).
const assignedAfterResultFor = ref<string | null>(null)
watch(
  () => [hub.value.activeFocusSurface, props.skillTest.id, props.skillTest.result] as const,
  ([surface, id, result]) => {
    if (surface === 'damageAssignment' && result) assignedAfterResultFor.value = id
  },
)
const flashAfterAssignment = computed(
  () => assignedAfterResultFor.value === props.skillTest.id && choices.value.length === 0,
)

// The card a test advanced asks its own choice on its spotlight (see agendaActChoice).
const onAgendaActSpotlight = computed(() => agendaActChoice(props.game, props.playerId) !== null)
const modalVisible = computed(
  () =>
    !onAgendaActSpotlight.value &&
    !flashAfterAssignment.value &&
    !uiLock.value &&
    !hasStorySpotlight.value &&
    hub.value.activeFocusSurface !== 'damageAssignment' &&
    hub.value.activeFocusSurface !== 'dedicatedScreen' &&
    hub.value.activeFocusSurface !== 'cardReveal',
)

// When a mid-test reaction triggers a nested action (e.g. Ursula Downs free Investigate),
// collapse the outer SkillTest modal into a non-blocking status pill so the map,
// ActionCommandDock, HandFan, and TargetPromptBar are unobstructed.
const yieldedToNestedAction = computed(
  () => hub.value.activeFocusSurface === 'none' && hub.value.windowKind === 'action',
)

/* "Spend 1 resource: +2 combat for this test (limit 3)" and the like: fast
 * abilities of this seat's own cards offered during the test. They raise the
 * numbers above, so they sit with them as buttons, each with its cost and how many
 * uses are left, rather than in the reaction list. */
const PUMP_SOURCES = new Set(['asset', 'event', 'skill', 'investigator'])
interface Pump {
  item: InterpretedChoice
  name: string
  image: string | null
  art: string | undefined
  cost: string
  used: number
  limit: number | null
}
// Physical Training and Physical Training (2) would otherwise read the same.
function withLevel(name: string, cardCode: string | null): string {
  const xp = cardCode ? dbCards.getDbCard(cardCode.replace(/^c/, ''))?.xp : undefined
  return xp ? `${name} (${xp})` : name
}
const pumps = computed<Pump[]>(() => {
  const mine = Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)
  return hub.value.reactionStack.fasts.flatMap((item) => {
    if (!item.sourceRef || !PUMP_SOURCES.has(item.sourceRef.kind)) return []
    const ability = (item.message as { ability?: Ability }).ability
    if (!ability) return []
    const cost = (ability.type as { cost?: Parameters<typeof formatCost>[0] }).cost
    const limit = ability.limit && ['PerTest', 'PerTestOrAbility'].includes(ability.limit.per) ? ability.limit.count : null
    return [{
      item,
      name: withLevel(formatChoiceTitle(item, props.game, dbCards, t), ability.cardCode),
      image: resolveEntityThumbnailUrl(props.game, item.sourceRef),
      art: resolveEntityOverlayImageId(props.game, item.sourceRef),
      cost: cost ? formatCost(cost, t) : '',
      used: mine?.usedAbilityTimes?.[abilityUseKey(ability.source, ability.index)] ?? 0,
      limit,
    }]
  })
})
const pumpIndexes = computed(() => new Set(pumps.value.map((p) => p.item.index)))

/* What the other seats did since this test opened (A), read off the log at hand: the
 * engine opens a group for each test (log.testOpens*) and puts commits in it, and
 * uncommitting or an undo simply leaves the line out of the next log. The tester's own
 * doings show in the numbers, so they are left out. The announcer holds these back
 * for the same reason (see ActionAnnouncer). */
const gameLog = inject<Ref<readonly LogEntry[]>>('gameLog', ref([]))
const FEED_KEYS = new Set(['log.commits', 'log.triggersAbility', 'log.triggersForcedAbility'])
// Something falling during the test is news whoever did it -- the tester included: an enemy
// a teammate's reaction finished off would otherwise go unseen behind this screen.
const DEFEAT_KEYS = new Set(['log.defeated', 'log.defeatedBy'])
const headOf = (e: LogEntry) => e.body.find((p): p is Extract<LogPart, { tag: 'LogI18n' }> => p.tag === 'LogI18n')
const testFeed = computed(() => {
  const entries = gameLog.value
  let start = -1
  for (let i = entries.length - 1; i >= 0; i--) {
    if (headOf(entries[i])?.contents[0].startsWith('log.testOpens')) {
      start = i
      break
    }
  }
  if (start < 0) return []
  const tester = props.skillTest.investigator
  return entries.slice(start + 1).flatMap((e) => {
    const head = headOf(e)
    if (!head) return []
    const [key, vars] = head.contents
    if (e.audience?.tag === 'OnlyPlayer' && e.audience.contents !== props.playerId) return []
    const text = e.body.map((part) => renderLogPart(part, { t, dbCards, playerId: props.playerId })).join('')
    if (DEFEAT_KEYS.has(key)) {
      const target = vars.target?.tag === 'LogRefPart' ? vars.target.contents : null
      const source = vars.source?.tag === 'LogRefPart' ? vars.source.contents : null
      // A basic attack is the enemy's own Fight ability, so the engine names the enemy as
      // what defeated it: that is the tester's attack, and "by itself" is left unsaid.
      const selfSourced = !!source?.entityId && source.entityId === target?.entityId
      const ownerId = selfSourced
        ? (props.skillTest.action === 'Fight' ? tester : null)
        : source?.kind === 'RefInvestigator'
          ? source.entityId
          : source?.kind === 'RefAsset' && source.entityId
            ? props.game.assets?.[source.entityId]?.controller ?? null
            : null
      const owner = ownerId ? props.game.investigators[ownerId] : null
      return [{
        key: e.seq,
        portrait: owner ? portraitImage(owner.cardCode) : null,
        image: target?.cardCode ? cardImage(target.cardCode) : null,
        text: selfSourced
          ? renderLogPart({ tag: 'LogI18n', contents: ['log.defeated', { target: vars.target }] }, { t, dbCards, playerId: props.playerId })
          : text,
      }]
    }
    if (e.kind !== 'Action' && !FEED_KEYS.has(key)) return []
    const actorPart = vars.investigator
    const actorId = actorPart?.tag === 'LogRefPart' ? actorPart.contents.entityId : null
    if (!actorId || actorId === tester) return []
    const actor = props.game.investigators[actorId]
    if (!actor) return []
    const art = Object.entries(vars)
      .filter(([name]) => name !== 'investigator')
      .map(([, part]) => (part.tag === 'LogRefPart' ? part.contents : null))
      .find((ref) => ref?.cardCode && !ref.faceDown)?.cardCode
    return [{
      key: e.seq,
      portrait: portraitImage(actor.cardCode),
      image: art ? cardImage(art) : null,
      text,
    }]
  })
})

/* Whom this test waits on (B): another seat -- the tester included -- deciding a
 * reaction, a forced or a fast trigger within it, or anything other than the commit
 * window every seat has during a test. Who, what, and the options in front of them,
 * read-only; nothing that points at a hand or a deck. */
const waitingSeats = computed(() =>
  hub.value.seatQuestions
    .filter(
      (s) =>
        !s.isCurrentPlayer &&
        s.choiceCount > 0 &&
        (s.hasReaction || s.hasForced || s.hasFast || s.windowKind !== 'skillTest'),
    )
    .flatMap((s) => {
      const inv = s.investigatorId ? props.game.investigators[s.investigatorId] : null
      if (!inv) return []
      return [{
        playerId: s.playerId,
        name: localizedInvestigatorName(inv.name.title),
        portrait: portraitImage(inv.cardCode),
        doing: seatDoing(s, t),
        rows: seatMirrorRows(props.game, s.playerId, t, dbCards).slice(0, 5),
      }]
    }),
)

// Reactions / Forced / Fast / Skip triggers occurring during the Skill Test (e.g. Wendy Adams ST.3 cancel & redraw).
const midTestReactions = computed<InterpretedChoice[]>(() => [
  ...hub.value.reactionStack.forced,
  ...hub.value.reactionStack.reactions,
  ...hub.value.reactionStack.objectives,
  ...hub.value.reactionStack.fasts.filter((item) => !pumpIndexes.value.has(item.index)),
  ...hub.value.reactionStack.other,
])
const midTestSkipChoice = computed(() => hub.value.reactionStack.skipChoice)
// After a boost the window offers only "another boost or skip": the skip then
// belongs at the end of the boost row, not alone in an empty trigger box.
const skipInPumpRow = computed(
  () => pumps.value.length > 0 && midTestReactions.value.length === 0 && midTestSkipChoice.value !== null,
)
// The skip moves the test on, as drawing the token does: it lives in the pinned footer.
const hasMidTestReactionPanel = computed(() => midTestReactions.value.length > 0)

const midTestReactionHeader = computed(() => {
  const stack = hub.value.reactionStack
  if (stack.forced.length > 0) return t('hud.dock.forcedHeader')
  if (stack.reactions.length > 0) return t('hud.dock.reactionHeader')
  if (stack.objectives.length > 0) return t('hud.dock.objectiveHeader')
  if (stack.fasts.length > 0) return t('hud.dock.fastHeader')
  return t('hud.dock.timingHeader')
})

function reactionBadgeLabel(item: InterpretedChoice): string {
  switch (item.triggerKind) {
    case 'forced':
      return t('hud.dock.forcedBadge')
    case 'reaction':
      return t('hud.dock.reactionBadge')
    case 'objective':
      return t('hud.dock.objectiveBadge')
    case 'fast':
      return t('hud.dock.fastBadge')
    default:
      return t('hud.dock.triggerBadge')
  }
}

// Mid-test target/cost prompts (e.g. Wendy Adams's HandDiscardCost 1 #any after triggering her reaction).
const commitIndexSet = computed(() => new Set(committableHandChoices.value.map((c) => c.index)))
const midTestTargetChoices = computed<InterpretedChoice[]>(() => {
  const byIdx = new Map<number, InterpretedChoice>()
  for (const item of [...hub.value.targetChoices, ...hub.value.fallbackChoices]) {
    if (commitIndexSet.value.has(item.index)) continue
    if (!byIdx.has(item.index)) byIdx.set(item.index, item)
  }
  return Array.from(byIdx.values())
})

const midTestTargetHeader = computed(() =>
  resolvePromptHeader(hub.value, props.game, dbCards, t, {
    choices: midTestTargetChoices.value,
    defaultStyle: 'target',
  }),
)

// ST.7 simultaneous result resolution ordering prompt (e.g. Fight damage + Overpower draw).
const resultOrderPrompt = computed(() =>
  findSkillTestResultOrder(props.game, props.playerId, hub.value, dbCards, t),
)

const toast = useToast()

function chooseResultOrderItem(item: SkillTestResultOrderItem) {
  const prompt = resultOrderPrompt.value
  if (prompt) {
    if (prompt.items.length === 2) {
      const other = prompt.items.find((entry) => entry.index !== item.index)
      if (other) {
        toast.success(
          `${t('hud.skillTest.resultOrderResolvedTitle')} — ${t('hud.skillTest.resultOrderResolvedDetail', {
            first: item.title,
            second: other.title,
          })}`,
          { timeout: 4200 },
        )
      }
    } else if (prompt.items.length > 2) {
      toast.info(
        `${t('hud.skillTest.resultOrderStepTitle', { remaining: prompt.items.length - 1 })} — ${t(
          'hud.skillTest.resultOrderStepDetail',
          { first: item.title },
        )}`,
        { timeout: 2800 },
      )
    }
  }
  choose(item.index)
}

// Track chaos tokens canceled mid-test (e.g. Wendy Adams cancel & redraw) within the same skillTest.id
const seenTokensInTest = ref<Map<string, { id: string; face: TokenFace }>>(new Map())
const canceledTokensInTest = ref<Array<{ id: string; face: TokenFace }>>([])

watch(
  () => [props.skillTest.id, props.game.skillTestChaosTokens] as const,
  ([testId, currentTokens], prev) => {
    const prevTestId = prev?.[0]
    if (prevTestId !== testId) {
      const nextSeen = new Map<string, { id: string; face: TokenFace }>()
      for (const tk of currentTokens) nextSeen.set(tk.id, { id: tk.id, face: tk.face })
      seenTokensInTest.value = nextSeen
      canceledTokensInTest.value = []
      return
    }
    const currentIds = new Set(currentTokens.map((tk) => tk.id))
    const canceledIds = new Set(canceledTokensInTest.value.map((tk) => tk.id))
    const nextCanceled = [...canceledTokensInTest.value]
    for (const [id, entry] of seenTokensInTest.value.entries()) {
      if (!currentIds.has(id) && !canceledIds.has(id)) {
        nextCanceled.push(entry)
        canceledIds.add(id)
      }
    }
    const nextSeen = new Map(seenTokensInTest.value)
    for (const tk of currentTokens) {
      nextSeen.set(tk.id, { id: tk.id, face: tk.face })
    }
    seenTokensInTest.value = nextSeen
    canceledTokensInTest.value = nextCanceled
  },
  { immediate: true },
)

function choose(idx: number) {
  highlight.clearHover()
  emit('choose', idx)
}

function switchToSeat(seatPlayerId: string) {
  if (switchInvestigator) switchInvestigator(seatPlayerId)
}

// Target / source card resolution (mirrors SkillTest.vue including Swarm & DeckCardEnemy)
const concealedTarget = computed(() => {
  const contents = props.skillTest.target?.contents
  if (typeof contents !== 'string') return null
  return props.game.concealed[contents] ?? null
})

const isConcealed = computed(() => {
  if (concealedTarget.value) return true
  return (
    props.skillTest.source.tag === 'AbilitySource' &&
    props.skillTest.source.contents[0].tag === 'ConcealedCardSource'
  )
})

const targetCardId = computed(
  () => props.skillTest.targetCard ?? (isConcealed.value ? null : props.skillTest.sourceCard),
)
const targetCard = computed(() => (targetCardId.value ? props.game.cards[targetCardId.value] : null))

const cardIsRevealed = (cardId: string | null | undefined) => {
  if (!cardId) return true
  const location = Object.values(props.game.locations).find((c) => c.cardId === cardId)
  return location?.revealed ?? true
}
const targetCardRevealed = computed(() => cardIsRevealed(targetCardId.value))

type SwarmEnemy = Omit<Enemy, 'placement'> & {
  placement: { tag: 'AsSwarm'; swarmHost: string; swarmCard: Cards.Card }
}
const swarmEnemy = computed<SwarmEnemy | null>(() => {
  const enemy = Object.values(props.game.enemies).find((e): e is SwarmEnemy => {
    if (e.placement.tag !== 'AsSwarm') return false
    return Cards.toCardContents(e.placement.swarmCard).id === props.skillTest.targetCard
  })
  return enemy ? { ...enemy } : null
})
const swarmHost = computed(() => {
  if (!swarmEnemy.value) return null
  const host = props.game.enemies[swarmEnemy.value.placement.swarmHost]
  return host ? props.game.cards[host.cardId] : null
})

const deckCardEnemy = computed(() => {
  if (!targetCardId.value || swarmEnemy.value) return null
  const physical = targetCard.value
  if (!physical || physical.tag !== 'PlayerCard') return null
  const code = Cards.toCardContents(physical).cardCode
  return (
    Object.values(props.game.enemies).find(
      (e) => e.cardId === targetCardId.value && e.cardCode !== code,
    ) ?? null
  )
})

const deckCardEnemyCard = computed<Cards.Card | null>(() => {
  const enemy = deckCardEnemy.value
  if (!enemy || !targetCard.value) return null
  return {
    tag: 'EncounterCard',
    contents: { ...Cards.toCardContents(targetCard.value), cardCode: enemy.cardCode },
  }
})

const sourceCard = computed(() => {
  if (!props.skillTest.sourceCard) return null
  if (props.skillTest.sourceCard === props.skillTest.targetCard) return null
  const card = props.game.cards[props.skillTest.sourceCard]
  if (targetCard.value === card) return null
  return card
})
const sourceCardRevealed = computed(() => cardIsRevealed(props.skillTest.sourceCard))

// Why this test is happening: the header line the intro flies the cause into.
const introState = useSkillTestIntro()
const cause = computed(() => skillTestCause(props.game, props.skillTest, dbCards))
const causeTargetName = computed(() => {
  if (!targetCard.value) return ''
  const name = lookupCardName(dbCards, asCardCode(targetCard.value))
  return name === cause.value.name ? '' : name
})
const causeChip = computed(() =>
  cause.value.kind === 'action' && props.skillTest.action
    ? `${t('hud.skillTest.cause.action')} · ${t(`hud.skillTest.actionName.${props.skillTest.action}`, props.skillTest.action)}`
    : t(`hud.skillTest.cause.${cause.value.kind}`),
)

const skillValue = computed(() => {
  const result = skillTestResults.value
  const cap = (a: number) => Math.max(0, a)
  if (result !== null) {
    const {
      skillTestResultsSkillValue,
      skillTestResultsIconValue,
      skillTestResultsChaosTokensValue,
    } = result
    return cap(
      skillTestResultsSkillValue + skillTestResultsIconValue + skillTestResultsChaosTokensValue,
    )
  }
  return cap(props.skillTest.modifiedSkillValue)
})

const testResult = computed(() => {
  const result = skillTestResults.value
  if (result !== null) {
    const forced = props.skillTest.resultForced ? props.skillTest.result?.contents?.[1] : undefined
    if (forced !== undefined) return forced
    return skillValue.value - result.skillTestResultsDifficulty
  }
  return null
})

const resultMargin = computed(() => {
  if (!skillTestResults.value || testResult.value === null) return 0
  const mod = skillTestResults.value.skillTestResultsResultModifiers || 0
  return skillTestResults.value.skillTestResultsSuccess
    ? testResult.value + mod
    : Math.abs(testResult.value - mod)
})

const focusedChaosTokens = computed(() => {
  const skillTestTokenIds = new Set(props.game.skillTestChaosTokens.map((tk) => tk.id))
  return props.game.focusedChaosTokens.filter((tk) => !skillTestTokenIds.has(tk.id))
})

// In a reveal window (e.g. Wendy's reaction) the drawn token is only focused, not
// yet a skill-test token; show it in the medallion where the drawn token belongs.
const focusedInMedallion = computed(
  () => focusedChaosTokens.value.length > 0 && props.game.skillTestChaosTokens.length === 0,
)

const revealedFaceSet = computed(() => {
  const tokens =
    props.skillTest.resolvedChaosTokens.length > 0
      ? props.skillTest.resolvedChaosTokens
      : props.skillTest.revealedChaosTokens
  const skillTestTokens = new Map(props.game.skillTestChaosTokens.map((tk) => [tk.id, tk]))
  const set = new Set<TokenFace>()
  for (const token of tokens) {
    const displayed = skillTestTokens.get(token.id) ?? token
    const faces = displayed.modifiedFaces?.length ? displayed.modifiedFaces : [token.face]
    for (const f of faces) set.add(f)
  }
  return set
})

// Always show scenario symbol token effects (before AND after drawing a token) so players
// can factor Skull/Cultist/Tablet/ElderThing risks into commit decisions, while highlighting
// whichever face(s) were actually revealed in this skill test.
const tokenEffects = computed(() => {
  const scenario = props.game.scenario
  const baseEntries = buildScenarioSymbolTokenReference(props.game, scenario, dbCards, t, te)
  const byFace = new Map(
    baseEntries.map((entry) => [
      entry.face,
      {
        face: entry.face,
        count: entry.count,
        image: entry.image,
        html: entry.effectHtml,
        cards: entry.liveEffects,
        revealed: revealedFaceSet.value.has(entry.face),
      },
    ]),
  )

  // Also include any revealed non-symbol token carrying a dynamic card effect
  for (const entry of props.skillTest.valueBreakdown?.tokens ?? []) {
    if (entry.effects.length === 0) continue
    if (!revealedFaceSet.value.has(entry.face)) continue
    if (byFace.has(entry.face)) continue
    const cards = entry.effects.map((effect) => {
      const { value, text: effText } = chaosTokenEffectParts(effect, t)
      return {
        name: effect.name,
        value,
        text: effText === null ? null : formatContent(effText),
        applied: effect.applied,
      }
    })
    byFace.set(entry.face, {
      face: entry.face,
      count: 0,
      image: chaosTokenImage(entry.face),
      html: null,
      cards,
      revealed: true,
    })
  }

  return Array.from(byFace.values()).filter((e) => e.html || e.cards.length > 0)
})

// Modifiers
const shouldRender = (mod: Modifier) => {
  const { type } = mod
  if (!('tag' in type)) return false
  if (
    [
      'DiscoveredClues',
      'CancelEffects',
      'DamageDealt',
      'AnySkillValue',
      'SkillModifier',
      'AddSkillValue',
      'RevealAnotherChaosToken',
      'DoubleSuccess',
      'DoubleDifficulty',
      'AutomaticallyFailIfSucceedByAtLeast',
    ].includes(type.tag)
  ) {
    return true
  }
  if (type.tag === 'ActionSkillModifier') return type.action === props.skillTest.action
  if (type.tag === 'CannotCommitCards') {
    return props.playerId === props.game.investigators[props.skillTest.investigator]?.playerId
  }
  if (
    type.tag === 'OtherModifier' &&
    (type.contents === 'MayIgnoreLocationEffectsAndKeywords' ||
      type.contents === 'SkillIconsSubtract')
  ) {
    return true
  }
  return false
}

const yourModifiers = computed(() => {
  const inv = Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)
  if (!inv || inv.id === props.skillTest.investigator) return []
  return (inv.modifiers ?? []).filter((m) => m.type.tag === 'CannotCommitCards')
})

const modifiers = computed(() => [
  ...(props.game.investigators[props.skillTest.investigator]?.modifiers ?? []).filter(shouldRender),
  ...yourModifiers.value,
  ...(props.skillTest.modifiers ?? []).filter(
    (m) =>
      !(m.type.tag === 'OtherModifier' && m.type.contents === 'AddChaosTokenValue') &&
      (m.type.tag !== 'MetaModifier' || m.type.contents === 'ThreeAces1'),
  ),
])

function modifierSource(mod: Modifier) {
  if (mod.card) return cardArt(Cards.toCardContents(mod.card).cardCode)
  return sourceCardCode(mod.source, props.game)
}

function isSkillTestAbility(v: Message): v is AbilityLabel {
  if ('ability' in v && 'source' in v.ability) {
    const { source } = v.ability
    if (source.sourceTag === 'ProxySource') return source.source.tag === 'SkillTestSource'
  }
  return false
}

const abilities = computed<AbilityMessage[]>(() =>
  choices.value.reduce<AbilityMessage[]>(
    (acc, v, i) => (isSkillTestAbility(v) ? [...acc, { contents: v, displayAsAction: false, index: i }] : acc),
    [],
  ),
)

const createModifier = (
  target: { tag: string; contents: string },
  modifier: { tag: string; contents: unknown },
) => debug.skillTestModifier(props.game.id, props.skillTest.id, target, modifier)

const adjustDebugSkillValue = (event: MouseEvent, direction: 1 | -1) => {
  const amount = event.shiftKey ? 5 : 1
  createModifier(
    { tag: 'InvestigatorTarget', contents: props.skillTest.investigator },
    { tag: 'AnySkillValue', contents: direction * amount },
  )
}

</script>

<template>
  <Teleport to="body">
    <template v-if="modalVisible">
      <!-- Minimized floating pill so user can peek at the board, or paused status pill during a nested triggered action -->
      <MinimizedPill
        v-if="minimized || yieldedToNestedAction || (asPill && !watchExpanded)"
        :title="
          yieldedToNestedAction
            ? t('hud.skillTest.pausedForAction', { title: testTitle })
            : watchingOnly
              ? `${testedInvestigatorName} · ${causeChip} ${cause.name} (${skillValue} vs ${skillTest.modifiedDifficulty})`
              : `${testTitle} (${skillValue} vs ${skillTest.modifiedDifficulty})`
        "
        :expand-label="yieldedToNestedAction ? undefined : t('hud.skillTest.expand')"
        :tone="yieldedToNestedAction ? 'muted' : 'default'"
        :placement="asPill && !minimized && !yieldedToNestedAction ? 'corner' : 'top'"
        @expand="minimized = false; watchExpanded = true"
      />

      <div v-else class="skill-test-focus-wrapper" :class="{ 'st-intro-pending': introState.pending.value }">
        <div class="skill-test-stage" data-game-actionable="true">
      <!-- Left: Target / Cause Card -->
      <div
        v-if="swarmEnemy || deckCardEnemy || targetCard || isConcealed || sourceCard"
        class="st-card-pane"
      >
        <div v-if="swarmEnemy || deckCardEnemy" class="st-target-card st-target-card--swarm">
          <img :src="imgsrc('backs/back_player.jpg')" class="card" />
          <Card
            v-if="swarmHost ?? deckCardEnemyCard"
            :game="game"
            :card="(swarmHost ?? deckCardEnemyCard)!"
            :revealed="true"
            playerId=""
          />
        </div>
        <Card
          v-else-if="targetCard"
          :game="game"
          :card="targetCard"
          :revealed="targetCardRevealed"
          playerId=""
          class="st-target-card"
        />
        <img
          v-else-if="isConcealed"
          :src="imgsrc('mini-cards/concealed-card.jpg')"
          :data-image="imgsrc('mini-cards/concealed-card.jpg')"
          class="st-target-card st-target-card--concealed"
        />
        <div v-if="sourceCard" class="st-source-subcard">
          <Card :game="game" :card="sourceCard" :revealed="sourceCardRevealed" playerId="" />
        </div>
      </div>

      <!-- Right: Digital-Edition Parchment Panel -->
      <div class="st-parchment-pane">
        <header class="st-header">
          <div class="st-header-left">
            <img
              v-if="investigatorPortrait"
              :src="investigatorPortrait"
              alt=""
              class="st-investigator-portrait"
            />
            <div class="st-header-titles">
              <h2 class="st-title">{{ testTitle }}</h2>
              <span class="st-subtitle">{{ testedInvestigatorName }}</span>
            </div>
          </div>

          <div class="st-header-actions">
            <button
              v-for="seat in supportSwitchSeats"
              :key="seat.playerId"
              type="button"
              class="st-switch-btn"
              :class="{ 'st-switch-btn--active': seat.hasQuestion }"
              :title="t('hud.skillTest.switchSeat', { name: seat.name })"
              @click="switchToSeat(seat.playerId)"
            >
              <img :src="seat.portrait" alt="" class="st-switch-btn__img" />
              <span>{{ seat.name }}</span>
            </button>

            <button
              type="button"
              class="st-icon-btn"
              :title="t('hud.skillTest.showSteps')"
              @click="showSteps = !showSteps"
            >
              ST
            </button>
            <button
              type="button"
              class="st-icon-btn"
              :title="t('hud.skillTest.minimize')"
              @click="minimized = true"
            >
              —
            </button>
          </div>
        </header>

        <div v-if="cause.image || cause.name" class="st-cause">
          <img
            v-if="cause.image"
            :src="cause.image"
            alt=""
            class="st-cause-slot"
            :class="{ 'st-cause-slot--sideways': cause.sideways }"
            :data-image-id="cause.art ?? undefined"
          />
          <div class="st-cause__text">
            <span class="st-cause__chip" :class="`st-cause__chip--${cause.kind}`">{{ causeChip }}</span>
            <span class="st-cause__name">{{ cause.name }}</span>
            <span v-if="causeTargetName" class="st-cause__target">→ {{ causeTargetName }}</span>
          </div>
        </div>

        <!-- Optional ST.1~ST.8 bar -->
        <div v-if="skipTriggersEnabled" class="st-skip-notice">
          <span>{{ t('skillTest.skipTriggersActiveNotice') }}</span>
          <button type="button" class="st-skip-notice__btn" @click="openSkipTriggersSetting">
            {{ t('skillTest.skipTriggersAdjust') }}
          </button>
        </div>

        <div v-if="showSteps || debug.active" class="st-steps-bar">
          <span :class="{ active: skillTest.step === 'DetermineSkillOfTestStep' }">ST.1</span>
          <span :class="{ active: skillTest.step === 'SkillTestFastWindow1' }">⚡</span>
          <span :class="{ active: skillTest.step === 'CommitCardsFromHandToSkillTestStep' }">ST.2</span>
          <span :class="{ active: skillTest.step === 'SkillTestFastWindow2' }">⚡</span>
          <span :class="{ active: skillTest.step === 'RevealChaosTokenStep' }">ST.3</span>
          <span :class="{ active: skillTest.step === 'ResolveChaosSymbolEffectsStep' }">ST.4</span>
          <span :class="{ active: skillTest.step === 'DetermineInvestigatorsModifiedSkillValueStep' }">ST.5</span>
          <span :class="{ active: skillTest.step === 'DetermineSuccessOrFailureOfSkillTestStep' }">ST.6</span>
          <span :class="{ active: skillTest.step === 'ApplySkillTestResultsStep' }">ST.7</span>
          <span :class="{ active: skillTest.step === 'SkillTestEndsStep' }">ST.8</span>
        </div>

        <!-- Core Comparison: YOUR SKILL vs CHAOS BAG vs DIFFICULTY -->
        <div class="st-comparison" :class="{ 'st-comparison--focused': focusedInMedallion }">
          <div class="st-stat-block st-stat-block--skill">
            <span class="st-stat-label">
              {{
                skillTestResults
                  ? t('hud.skillTest.finalSkill')
                  : isSupportingOther
                    ? t('hud.skillTest.theirSkill')
                    : t('hud.skillTest.yourSkill')
              }}
            </span>
            <div class="st-stat-value-row">
              <button
                v-if="debug.active"
                type="button"
                class="debug-stepper-button"
                @click="adjustDebugSkillValue($event, -1)"
              >−</button>
              <span v-for="(sk, idx) in skills" :key="idx" :class="`${sk}-icon st-skill-glyph`" />
              <span v-if="skills.length === 0 && skillTest.baseValue.tag === 'HalfResourcesOf'" class="st-half-resources">
                <img :src="imgsrc('tokens/resource.png')" alt="" />÷ 2
              </span>
              <span class="st-stat-times">×</span>
              <span class="st-stat-number st-stat-number--skill">{{ skillValue }}</span>
              <button
                v-if="debug.active"
                type="button"
                class="debug-stepper-button"
                @click="adjustDebugSkillValue($event, 1)"
              >+</button>
            </div>
          </div>

          <div class="st-chaos-center">
            <ChaosBagView
              :game="game"
              :chaosBag="chaosBag"
              :skillTest="skillTest"
              :playerId="playerId"
              @choose="choose"
            />
          </div>

          <div v-if="focusedInMedallion" class="st-medallion-tokens">
            <Token
              v-for="focusedToken in focusedChaosTokens"
              :key="focusedToken.id"
              :token="focusedToken"
              :playerId="playerId"
              :game="game"
              @choose="choose"
            />
          </div>

          <div class="st-stat-block st-stat-block--diff">
            <span class="st-stat-label st-stat-label--diff">{{ t('hud.skillTest.difficulty') }}</span>
            <div class="st-stat-value-row">
              <button
                v-if="debug.active"
                type="button"
                class="debug-stepper-button"
                @click="createModifier({ tag: 'SkillTestTarget', contents: skillTest.id }, { tag: 'Difficulty', contents: -1 })"
              >−</button>
              <span v-for="(sk, idx) in skills" :key="idx" :class="`${sk}-icon st-skill-glyph st-skill-glyph--diff`" />
              <span v-if="skills.length > 0" class="st-stat-times">×</span>
              <span class="st-stat-number st-stat-number--diff">{{ skillTest.modifiedDifficulty }}</span>
              <button
                v-if="debug.active"
                type="button"
                class="debug-stepper-button"
                @click="createModifier({ tag: 'SkillTestTarget', contents: skillTest.id }, { tag: 'Difficulty', contents: 1 })"
              >+</button>
            </div>
          </div>
        </div>

        <!-- Canceled chaos tokens history (e.g. Wendy Adams cancel & redraw) -->
        <div v-if="canceledTokensInTest.length > 0" class="st-canceled-tokens">
          <span class="st-canceled-tokens__label">{{ t('hud.skillTest.canceledTokens') }}</span>
          <div class="st-canceled-tokens__list">
            <span
              v-for="tk in canceledTokensInTest"
              :key="tk.id"
              class="st-canceled-token-chip"
            >
              <img :src="chaosTokenImage(tk.face)" :alt="tk.face" class="st-canceled-token-chip__img" draggable="false" />
            </span>
          </div>
        </div>

        <!-- Focused extra chaos tokens -->
        <div v-if="focusedChaosTokens.length > 0 && !focusedInMedallion" class="st-focused-tokens">
          <Token
            v-for="focusedToken in focusedChaosTokens"
            :key="focusedToken.id"
            :token="focusedToken"
            :playerId="playerId"
            :game="game"
            @choose="choose"
          />
        </div>

        <!-- Always-available scenario symbol token reference (highlights revealed faces) -->
        <div v-if="tokenEffects.length > 0" class="st-token-effects">
          <div
            v-for="effect in tokenEffects"
            :key="effect.face"
            class="st-token-effect-row"
            :class="{ 'st-token-effect-row--revealed': effect.revealed }"
          >
            <div class="st-token-effect-row__head">
              <img :src="effect.image" alt="" class="st-token-effect-row__img" />
              <span v-if="effect.count > 0" class="st-token-effect-row__count">×{{ effect.count }}</span>
            </div>
            <div class="st-token-effect-row__body">
              <div v-if="effect.html" v-html="effect.html" />
              <div
                v-for="(c, i) in effect.cards"
                :key="i"
                class="st-token-addon"
                :class="{ 'st-token-addon--pending': !c.applied }"
              >
                <strong v-if="c.name">{{ c.name }}:</strong>
                <span v-if="c.text" v-html="c.text" />
                <span v-if="c.value" class="st-token-addon__val">{{ c.value }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- B: another seat deciding something within this test -->
        <div v-for="w in waitingSeats" :key="`wait-${w.playerId}`" class="st-waitbox">
          <div class="st-waitbox__head">
            <span class="st-waitbox__ring"><img :src="w.portrait" alt="" /></span>
            <b>{{ w.name }}</b>
            <span class="st-waitbox__doing">{{ w.doing }}</span>
          </div>
          <div v-if="w.rows.length > 0" class="st-waitbox__rows">
            <div v-for="row in w.rows" :key="row.key" class="st-waitbox__row">
              <img v-if="row.image" :src="row.image" alt="" />
              <span v-html="row.title" />
            </div>
          </div>
        </div>

        <!-- A: what the other seats did since this test opened -->
        <div v-if="testFeed.length > 0" class="st-feed">
          <div class="st-feed__head">
            <span>{{ t('hud.skillTest.feedTitle') }}</span>
            <span class="st-feed__count">{{ testFeed.length }}</span>
          </div>
          <div v-for="item in testFeed" :key="item.key" class="st-feed__row">
            <img v-if="item.portrait" :src="item.portrait" alt="" class="st-feed__portrait" />
            <img v-if="item.image" :src="item.image" alt="" class="st-feed__thumb" />
            <span class="st-feed__text">{{ item.text }}</span>
          </div>
        </div>

        <!-- Mid-test Reaction / Forced / Fast Triggers & Skip (e.g. Wendy Adams ST.3 re-draw) -->
        <div v-if="hasMidTestReactionPanel" class="st-reaction-box">
          <div class="st-reaction-box__head">
            <span class="st-reaction-box__title">{{ midTestReactionHeader }}</span>
            <span v-if="midTestReactions.length > 0" class="st-reaction-box__count">
              {{ midTestReactions.length }}
            </span>
          </div>
          <div class="st-reaction-list">
            <WideCardTile
              v-for="item in midTestReactions"
              :key="item.index"
              :title="formatChoiceTitle(item, game, dbCards, t)"
              :image="resolveEntityThumbnailUrl(game, item.sourceRef ?? item.targetRef)"
              :overlay-id="resolveEntityOverlayImageId(game, item.sourceRef ?? item.targetRef)"
              :badge="reactionBadgeLabel(item)"
              :tone="item.triggerKind"
              :desc-html="formatChoiceDescriptionHtml(item, t, dbCards)"
              @mouseenter="highlight.setHoverIds(item.highlightIds)"
              @mouseleave="highlight.clearHover()"
              @click="choose(item.index)"
            />
          </div>
        </div>

        <!-- Mid-test Target / Cost Prompts (e.g. Wendy Adams HandDiscardCost 1 #any) -->
        <div v-if="midTestTargetChoices.length > 0" class="st-target-box">
          <div class="st-target-box__head">{{ midTestTargetHeader }}</div>
          <div class="st-target-list">
            <WideCardTile
              v-for="item in midTestTargetChoices"
              :key="item.index"
              :title="formatChoiceTitle(item, game, dbCards, t)"
              :image="resolveEntityThumbnailUrl(game, item.targetRef ?? item.sourceRef)"
              :kind="(item.targetRef ?? item.sourceRef)?.kind"
              :overlay-id="resolveEntityOverlayImageId(game, item.targetRef ?? item.sourceRef)"
              @mouseenter="highlight.setHoverIds(item.highlightIds)"
              @mouseleave="highlight.clearHover()"
              @click="choose(item.index)"
            />
          </div>
        </div>

        <!-- Waiting for teammate seat switcher banner when current seat has 0 choices -->
        <div
          v-if="choices.length === 0 && supportSwitchSeats.length > 0"
          class="st-teammate-wait-box"
        >
          <span class="st-teammate-wait-box__label">{{ t('hud.skillTest.waitingForTeammate') }}</span>
          <div class="st-teammate-wait-box__seats">
            <button
              v-for="seat in supportSwitchSeats"
              :key="`wait-${seat.playerId}`"
              type="button"
              class="st-switch-btn st-switch-btn--active"
              @click="switchToSeat(seat.playerId)"
            >
              <img :src="seat.portrait" alt="" class="st-switch-btn__img" />
              <span>{{ seat.name }}</span>
            </button>
          </div>
        </div>

        <!-- Result stamp (SUCCESS / FAILURE) -->
        <div
          v-if="skillTestResults"
          class="st-result-stamp"
          :class="skillTestResults.skillTestResultsSuccess ? 'st-result-stamp--success' : 'st-result-stamp--failure'"
        >
          <span class="st-result-stamp__word">
            {{
              skillTestResults.skillTestResultsSuccess
                ? t('hud.skillTest.success')
                : t('hud.skillTest.failure')
            }}
          </span>
          <span class="st-result-stamp__margin">
            {{
              skillTestResults.skillTestResultsSuccess
                ? t('hud.skillTest.succeededBy', { margin: resultMargin })
                : t('hud.skillTest.failedBy', { margin: resultMargin })
            }}
          </span>
        </div>

        <!-- Committed Cards -->
        <div v-if="committedCards.length > 0 || uncommitChoices.length > 0" class="st-committed-box">
          <div class="st-section-caption">
            {{
              skillTest.step === 'CommitCardsFromHandToSkillTestStep'
                ? t('toBeCommitted')
                : t('committedCards')
            }}
          </div>
          <CommittedSkills
            v-if="committedCards.length > 0"
            :game="game"
            :cards="committedCards"
            :playerId="playerId"
            @choose="choose"
          />
          <div v-if="uncommitChoices.length > 0" class="st-uncommit-row">
            <button
              v-for="item in uncommitChoices"
              :key="item.index"
              type="button"
              class="st-uncommit-btn"
              :data-image-id="resolveEntityOverlayImageId(game, item.targetRef)"
              data-card-overlay-above="true"
              @click="choose(item.index)"
            >
              <span class="st-uncommit-btn__x">✕</span>
              <span>{{ t('hud.skillTest.uncommit') }}: {{ formatChoiceTitle(item, game, dbCards, t) }}</span>
            </button>
          </div>
        </div>

        <!-- Quick Committable Hand Cards right inside the modal (excluding already-committed cards) -->
        <div v-if="availableCommitChoices.length > 0" class="st-commit-hand-box">
          <div class="st-section-caption">
            {{ t('hud.skillTest.commitFromHand') }}
          </div>
          <div class="st-commit-hand-list">
            <HybridCard
              v-for="item in availableCommitChoices"
              :key="item.index"
              :code="item.targetRef?.cardCode ?? ''"
              :name="formatChoiceTitle(item, game, dbCards, t)"
              :image="resolveEntityThumbnailUrl(game, item.targetRef) ?? undefined"
              @click="choose(item.index)"
            />
          </div>
        </div>

        <!-- Active Modifiers -->
        <div v-if="modifiers.length > 0" class="st-modifiers-row">
          <div
            v-for="(modifier, idx) in modifiers"
            :key="idx"
            class="st-modifier-pill"
            :data-image-id="modifierSource(modifier)"
            data-card-overlay-above="true"
          >
            <span v-if="modifier.type.tag === 'CannotCommitCards'">
              {{ cannotCommitCardsToWords(modifier.type) }}
            </span>
            <ModifierChip v-else :display="describeModifier(modifier)" variant="rail" />
          </div>
        </div>

        <!-- Simultaneous ST.7 Result Resolution Ordering Panel -->
        <div v-if="resultOrderPrompt" class="st-result-order-box">
          <div class="st-result-order-box__head">
            <span class="st-result-order-box__title">{{ resultOrderPrompt.title }}</span>
            <span class="st-result-order-box__count">
              {{ t('hud.skillTest.resultOrderCountBadge', { count: resultOrderPrompt.totalCount }) }}
            </span>
          </div>
          <p class="st-result-order-box__hint">{{ resultOrderPrompt.hint }}</p>
          <div class="st-result-order-list">
            <button
              v-for="item in resultOrderPrompt.items"
              :key="item.index"
              type="button"
              class="st-result-order-btn"
              :class="`st-result-order-btn--${item.kind}`"
              :data-image-id="item.overlayImageId ?? undefined"
              data-card-overlay-above="true"
              @mouseenter="item.highlightIds.length && highlight.setHoverIds(item.highlightIds)"
              @mouseleave="highlight.clearHover()"
              @click="chooseResultOrderItem(item)"
            >
              <img
                v-if="item.thumbnailUrl"
                :src="item.thumbnailUrl"
                alt=""
                class="st-result-order-btn__thumb"
                :class="{ 'st-result-order-btn__thumb--token': item.kind === 'token' }"
                draggable="false"
              />
              <div class="st-result-order-btn__body">
                <div class="st-result-order-btn__meta">
                  <span class="st-result-order-btn__kind">{{ item.kindLabel }}</span>
                </div>
                <span class="st-result-order-btn__title">{{ item.title }}</span>
                <span v-if="item.subtitle" class="st-result-order-btn__sub">{{ item.subtitle }}</span>
              </div>
              <span class="st-result-order-btn__cta">
                {{ t('hud.skillTest.resultOrderApplyFirst') }} ▸
              </span>
            </button>
          </div>
        </div>

        <!-- Skill test special abilities & embedded Question choices -->
        <div v-if="abilities.length > 0" class="st-abilities-row">
          <AbilityButton
            v-for="ability in abilities"
            :key="ability.index"
            :ability="ability.contents"
            :tooltipIsButtonText="true"
            :game="game"
            @click="choose(ability.index)"
          />
        </div>

        <div v-if="!resultOrderPrompt" class="st-embedded-question">
          <Question
            v-if="!collectionSearch"
            :game="game"
            :playerId="playerId"
            :isSkillTest="true"
            @choose="choose"
          />
        </div>

        <!-- Debug Pass/Fail shortcuts -->
        <div
          v-if="debug.active && skillTest.result?.tag === 'Unrun'"
          class="st-debug-bar"
        >
          <button
            type="button"
            class="st-debug-btn"
            @click="debug.send(game.id, { tag: 'SkillTestMessage', contents: { tag: 'PassSkillTest_' } })"
          >{{ $t('skillTestActions.passSkillTest') }}</button>
          <button
            type="button"
            class="st-debug-btn"
            @click="debug.send(game.id, { tag: 'SkillTestMessage', contents: { tag: 'FailSkillTest_' } })"
          >{{ $t('skillTestActions.failSkillTest') }}</button>
        </div>

        <!-- Primary Action Bar (div, not footer, to avoid base.css global fixed footer rule!) -->
        <!-- Boosts live in the pinned footer: in their window the skip is the way on. -->
        <div v-if="startSkillTestAction !== -1 || applyResultsAction !== -1 || pumps.length > 0 || midTestSkipChoice" class="st-footer">
          <div v-if="pumps.length > 0" class="st-pumps">
            <span class="st-pumps__title">{{ t('hud.skillTest.pumpTitle') }}</span>
            <button
              v-for="p in pumps"
              :key="p.item.index"
              type="button"
              class="st-pump"
              :data-image-id="p.art"
              @mouseenter="highlight.setHoverIds(p.item.highlightIds)"
              @mouseleave="highlight.clearHover()"
              @click="choose(p.item.index)"
            >
              <img v-if="p.image" :src="p.image" alt="" class="st-pump__img" />
              <span class="st-pump__text">
                <span class="st-pump__name">{{ p.name }}</span>
                <span v-if="p.cost" class="st-pump__cost">{{ p.cost }}</span>
              </span>
              <span v-if="p.limit !== null" class="st-pump__count">{{ p.used }}/{{ p.limit }}</span>
            </button>
            <button
              v-if="skipInPumpRow && midTestSkipChoice"
              type="button"
              class="st-skip-btn st-pumps__skip"
              @click="choose(midTestSkipChoice.index)"
            >
              {{ formatChoiceTitle(midTestSkipChoice, game, dbCards, t) }}
            </button>
          </div>
          <button
            v-if="midTestSkipChoice && !skipInPumpRow"
            type="button"
            class="st-skip-btn st-footer__skip"
            @click="choose(midTestSkipChoice.index)"
          >
            {{ formatChoiceTitle(midTestSkipChoice, game, dbCards, t) }}
          </button>
          <button
            v-if="startSkillTestAction !== -1"
            type="button"
            class="st-primary-btn"
            @click="choose(startSkillTestAction)"
          >
            {{ t('hud.skillTest.drawToken') }}
          </button>
          <button
            v-else-if="applyResultsAction !== -1"
            type="button"
            class="st-primary-btn"
            @click="choose(applyResultsAction)"
          >
            {{ t('hud.skillTest.continue') }}
          </button>
        </div>
      </div>
    </div>
  </div>
    </template>
  </Teleport>
</template>

<style scoped src="./debug/stepper.css"></style>
<style scoped>
.st-pumps {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.st-waitbox {
  margin: 0 16px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1.5px solid #7fb4ff;
  background: #16233a;
  color: #dbe7ff;
}
.st-waitbox__head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
}
.st-waitbox__head b {
  color: #a9cbff;
}
.st-waitbox__ring {
  position: relative;
  width: 28px;
  height: 28px;
  flex: none;
}
.st-waitbox__ring::before {
  content: '';
  position: absolute;
  inset: -3px;
  border-radius: 50%;
  border: 2.5px solid transparent;
  border-top-color: #7fb4ff;
  border-right-color: #7fb4ff;
  animation: st-wait-spin 1.1s linear infinite;
}
.st-waitbox__ring img {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
}
@keyframes st-wait-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .st-waitbox__ring::before { animation: none; }
}
.st-waitbox__doing {
  font-size: 0.74rem;
  color: #b9c8e2;
}
.st-waitbox__rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
}
.st-waitbox__row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px dashed rgba(127, 180, 255, 0.45);
  background: rgba(0, 0, 0, 0.2);
  font-size: 0.74rem;
}
.st-waitbox__row img {
  width: 22px;
  height: 30px;
  border-radius: 3px;
  object-fit: cover;
}
.st-feed {
  margin: 0 16px;
  padding: 7px 10px 8px;
  border-radius: 8px;
  background: #1f2633;
  color: #e9dcc0;
}
.st-feed__head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 4px;
  font-size: 0.74rem;
  font-weight: 700;
  color: #f3d999;
}
.st-feed__count {
  opacity: 0.7;
}
.st-feed__row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 0.74rem;
  animation: st-feed-new 1.2s ease-out;
}
.st-feed__row:first-of-type {
  border-top: none;
}
@keyframes st-feed-new {
  from { background: rgba(243, 217, 153, 0.25); }
  to { background: transparent; }
}
.st-feed__portrait {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
  border: 1.5px solid #b89a5c;
  flex: none;
}
.st-feed__thumb {
  width: 22px;
  height: 30px;
  border-radius: 3px;
  object-fit: cover;
  flex: none;
}
.st-feed__text {
  flex: 1;
  line-height: 1.35;
}
.st-footer__skip {
  align-self: center;
}
.st-pumps__skip {
  margin-left: auto;
  align-self: center;
}
.st-pumps__title {
  font-size: 0.78rem;
  font-weight: 800;
  opacity: 0.75;
}

.st-pump {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 3px 10px 3px 3px;
  border-radius: 8px;
  border: 1.5px solid #b89a5c;
  background: linear-gradient(180deg, #2a3446, #1b222e);
  color: #f7efde;
  cursor: pointer;
}

.st-pump:hover {
  border-color: #ffe29e;
  box-shadow: 0 0 10px rgba(255, 226, 158, 0.35);
}

.st-pump__img {
  width: 30px;
  height: 42px;
  object-fit: cover;
  border-radius: 4px;
}

.st-pump__text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.2;
}

.st-pump__name {
  font-size: 0.8rem;
  font-weight: 700;
}

.st-pump__cost {
  font-size: 0.72rem;
  color: #e9c27a;
}

.st-pump__count {
  margin-left: 4px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  color: #1d1608;
  background: #e6c97a;
}

.st-intro-pending {
  opacity: 0;
  pointer-events: none;
}

.skill-test-focus-wrapper {
  transition: opacity 0.25s ease;
}

.st-cause {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 16px;
  border-bottom: 1px solid rgba(46, 36, 24, 0.18);
}

.st-cause-slot {
  width: 44px;
  height: 62px;
  object-fit: cover;
  border-radius: 5px;
  flex: none;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
}

.st-cause-slot--sideways {
  width: 62px;
  height: 44px;
}

.st-cause__text {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
}

.st-cause__chip {
  padding: 1px 9px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  color: #1d1608;
  background: #e6c97a;
}

.st-cause__chip--location { background: #a9c8ea; }
.st-cause__chip--agenda,
.st-cause__chip--act { background: #eba5a5; }
.st-cause__chip--threat { background: #d4b8ff; }
.st-cause__chip--revelation { background: #ffc48c; }
.st-cause__chip--enemy { background: #ebb4a5; }

.st-cause__name {
  font-weight: 800;
}

.st-cause__target {
  font-weight: 600;
  opacity: 0.8;
}

.skill-test-focus-wrapper {
  position: fixed;
  inset: 0;
  z-index: 940;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  /* Starts below the game bar, which stays above overlays. */
  padding: 74px 290px 90px calc(var(--hud-left-width) + 6px);
}

.skill-test-stage {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  max-width: 820px;
  width: 100%;
  max-height: calc(100vh - 166px);
}

.st-card-pane {
  flex: 0 0 210px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.st-target-card :deep(.card),
.st-target-card--concealed {
  width: 210px !important;
  height: auto;
  border-radius: 10px;
  border: 2px solid rgba(214, 184, 122, 0.72);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.75);
}

.st-source-subcard :deep(.card) {
  width: 110px !important;
  border-radius: 6px;
  border: 1px solid rgba(214, 184, 122, 0.65);
}

.st-parchment-pane {
  flex: 1;
  min-width: 0;
  max-height: calc(100vh - 166px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-radius: 10px;
  border: 2px solid var(--gothic-brass-strong);
  background: var(--gothic-parchment-bg);
  color: var(--gothic-parchment-ink);
  box-shadow: var(--gothic-parchment-shadow);
}

.st-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 16px;
  border-bottom: 2px solid var(--gothic-parchment-rule);
  background: var(--gothic-parchment-header);
  box-shadow: inset 0 -1px 0 rgba(255, 252, 242, 0.55);
}

.st-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.st-investigator-portrait {
  width: 38px;
  height: 38px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid rgba(64, 48, 28, 0.55);
}

.st-header-titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.st-title {
  margin: 0;
  font-family: Georgia, serif;
  font-size: 1.08rem;
  font-weight: 800;
  color: #19140d;
}

.st-subtitle {
  font-size: 0.78rem;
  font-style: italic;
  color: #4c4030;
}

.st-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.st-switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px 3px 4px;
  border-radius: 16px;
  border: 1px solid rgba(72, 58, 38, 0.45);
  background: rgba(255, 251, 240, 0.85);
  color: #211a12;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}

.st-switch-btn--active {
  border-color: #2c7a5b;
  box-shadow: 0 0 8px rgba(44, 122, 91, 0.4);
}

.st-switch-btn__img {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
}

.st-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid rgba(46, 36, 24, 0.35);
  background: rgba(255, 250, 238, 0.72);
  color: #2b2217;
  font-size: 0.72rem;
  font-weight: 800;
  cursor: pointer;
}

.st-steps-bar {
  display: flex;
  justify-content: center;
  gap: 4px;
  padding: 0 12px;
  font-size: 0.68rem;
  font-weight: 700;
  color: rgba(46, 36, 24, 0.48);
}

.st-steps-bar .active {
  color: #fff;
  background: #5c3d1e;
  padding: 1px 6px;
  border-radius: 4px;
}

.st-comparison {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  grid-template-areas:
    'skill token diff'
    'bag bag bag'
    'stats stats stats';
  align-items: center;
  gap: 8px 10px;
  padding: 10px 16px 2px;
}

.st-stat-block--skill {
  grid-area: skill;
}

.st-stat-block--diff {
  grid-area: diff;
}

.st-stat-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.st-stat-label {
  padding-bottom: 3px;
  border-bottom: 1px solid rgba(83, 70, 52, 0.4);
  font-family: Georgia, serif;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #534634;
}

.st-stat-label--diff {
  border-bottom-color: rgba(139, 32, 32, 0.45);
  color: #8b2020;
}

.st-stat-times {
  font-family: Georgia, serif;
  font-size: 1rem;
  font-weight: 700;
  color: #5a4a36;
}

.st-skill-glyph--diff {
  color: #8b2020;
}

.st-stat-value-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.st-skill-glyph {
  font-size: 1.3rem;
}

.st-stat-number {
  font-family: Georgia, serif;
  font-size: 2rem;
  font-weight: 900;
  line-height: 1;
}

.st-stat-number--skill {
  color: #1d4e34;
}

.st-stat-number--diff {
  color: #8b2020;
}

/* ChaosBag's three parts join this grid: the drawn token sits between the two
   numbers like the Digital Edition medallion, the bag contents and odds go below. */
.st-chaos-center,
.st-chaos-center :deep(.chaos-bag) {
  display: contents;
}

.st-comparison--focused .st-chaos-center :deep(.chaos-bag-contents) {
  display: none;
}

.st-medallion-tokens,
.st-chaos-center :deep(.chaos-bag-contents) {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  grid-area: token;
  justify-self: center;
  min-width: 104px;
  min-height: 104px;
  padding: 10px;
  border-radius: 999px;
  gap: 4px;
  background: radial-gradient(circle, #e9dcc0 56%, #b49a6a 58%, #8a7148 68%, #d6c39c 71%, #b49a6a 100%);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
}

.st-medallion-tokens :deep(.token),
.st-chaos-center :deep(.chaos-bag-contents .token) {
  width: 72px;
  margin: 0;
}

.st-chaos-center :deep(.token-preview) {
  grid-area: bag;
  padding: 6px 10px;
  border-radius: 6px;
  background: rgba(46, 36, 24, 0.12);
}

.st-chaos-center :deep(.token-preview img) {
  width: 24px;
}

.st-chaos-center :deep(.bag-toolbar) {
  grid-area: stats;
  margin: -4px 0 0;
  border-radius: 6px;
  background: rgba(40, 32, 22, 0.82);
}

.st-focused-tokens {
  display: flex;
  justify-content: center;
  gap: 8px;
  padding: 0 14px;
}

.st-token-effects {
  margin: 0 14px;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(46, 36, 24, 0.09);
  border: 1px solid rgba(46, 36, 24, 0.22);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.78rem;
  text-align: left;
}

.st-token-effect-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 6px;
  background: rgba(18, 22, 30, 0.86);
  border: 1px solid rgba(196, 169, 118, 0.28);
  color: #f2e8d2;
  font-size: 0.8rem;
  line-height: 1.42;
}

.st-token-effect-row__body {
  flex: 1;
  min-width: 0;
  color: #f2e8d2;
}

.st-token-effect-row--revealed {
  background: rgba(84, 62, 24, 0.58);
  border-color: rgba(243, 217, 153, 0.85);
  box-shadow: 0 0 10px rgba(243, 217, 153, 0.28);
}

.st-token-effect-row__head {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  min-width: 40px;
}

.st-token-effect-row__count {
  font-size: 0.68rem;
  font-weight: 700;
  color: rgba(243, 234, 214, 0.82);
}

.st-token-effect-row__img {
  width: 26px;
  height: 26px;
  flex-shrink: 0;
}

.st-token-addon {
  margin-top: 2px;
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.st-token-addon__val {
  font-weight: 800;
}

/* Declared but not yet resolved. */
.st-token-addon--pending {
  opacity: 0.6;
  font-style: italic;
}

.st-skip-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 0 14px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px dashed rgba(92, 61, 30, 0.55);
  background: rgba(92, 61, 30, 0.12);
  color: #3d2f1d;
  font-size: 0.76rem;
}

.st-skip-notice__btn {
  flex-shrink: 0;
  padding: 3px 10px;
  border-radius: 12px;
  border: 1px solid rgba(72, 58, 38, 0.55);
  background: rgba(255, 251, 240, 0.9);
  color: #211a12;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.st-half-resources {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-weight: 800;
  color: #3d2f1d;
}

.st-half-resources img {
  width: 22px;
}

.st-result-stamp {
  margin: 2px auto;
  padding: 6px 22px;
  border-radius: 6px;
  border: 3px double currentColor;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  transform: rotate(-1.5deg);
}

.st-result-stamp--success {
  color: #1c5c32;
  background: rgba(34, 128, 66, 0.12);
}

.st-result-stamp--failure {
  color: #961e1e;
  background: rgba(164, 34, 34, 0.12);
}

.st-result-stamp__word {
  font-family: Georgia, serif;
  font-size: 1.35rem;
  font-weight: 900;
  letter-spacing: 0.12em;
}

.st-result-stamp__margin {
  font-size: 0.78rem;
  font-weight: 700;
}

.st-committed-box,
.st-commit-hand-box {
  margin: 0 14px;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(255, 252, 244, 0.52);
  border: 1px solid rgba(72, 58, 38, 0.25);
}

.st-section-caption {
  font-size: 0.74rem;
  font-weight: 700;
  color: #4f4130;
  margin-bottom: 6px;
  text-align: center;
}

.st-commit-hand-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, 92px);
  justify-content: center;
  gap: 8px;
}

.st-uncommit-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 6px;
}

.st-uncommit-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 5px;
  border: 1px solid rgba(154, 46, 36, 0.55);
  background: rgba(168, 48, 38, 0.14);
  color: #6b1d15;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}

.st-uncommit-btn:hover {
  background: rgba(168, 48, 38, 0.24);
  border-color: #9e2a20;
}

.st-uncommit-btn__x {
  font-size: 0.72rem;
}

.st-modifiers-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  padding: 0 14px;
}

.st-modifier-pill {
  font-size: 0.74rem;
}

.st-abilities-row,
.st-embedded-question {
  padding: 0 14px;
}

.st-debug-bar {
  display: flex;
  justify-content: center;
  gap: 8px;
  padding: 0 14px;
}

.st-debug-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid rgba(46, 36, 24, 0.45);
  background: rgba(40, 34, 28, 0.85);
  color: #f3e8d2;
  font-size: 0.74rem;
  cursor: pointer;
}

.st-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding: 8px 14px 12px;
  border-top: 1px solid rgba(46, 36, 24, 0.22);
  /* The pane scrolls once boosts and commits pile up; the draw button stays in view. */
  position: sticky;
  bottom: 0;
  z-index: 1;
  background: #d3c6a9; /* the parchment gradient's lower end */
}

.st-primary-btn {
  padding: 9px 26px;
  border-radius: 6px;
  border: 1px solid rgba(243, 217, 153, 0.8);
  background: linear-gradient(180deg, #2d3848, #1b222e);
  color: #f8edd4;
  font-size: 0.88rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.32);
  transition: all 0.14s ease;
}

.st-primary-btn:hover {
  border-color: #fff0c2;
  background: linear-gradient(180deg, #3c4b60, #252f40);
  transform: translateY(-1px);
}

.st-canceled-tokens {
  margin: -4px 14px 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 0.72rem;
  font-weight: 700;
  color: rgba(58, 42, 26, 0.85);
}

.st-canceled-tokens__list {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.st-canceled-token-chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  opacity: 0.65;
  filter: grayscale(0.45);
}

.st-canceled-token-chip::after {
  content: '';
  position: absolute;
  inset: 50% -2px auto -2px;
  height: 2px;
  background: #b8322c;
  transform: rotate(-32deg);
}

.st-canceled-token-chip__img {
  width: 22px;
  height: 22px;
  display: block;
}

.st-reaction-box,
.st-target-box,
.st-teammate-wait-box {
  margin: 0 14px;
  padding: 10px 12px;
  border-radius: 7px;
  background: rgba(18, 22, 30, 0.92);
  border: 1px solid rgba(243, 217, 153, 0.65);
  color: #f4ebd6;
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.32);
}

.st-reaction-box__head,
.st-target-box__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.78rem;
  font-weight: 800;
  color: #ffe8a3;
}

.st-reaction-box__count {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(243, 217, 153, 0.2);
  border: 1px solid rgba(243, 217, 153, 0.55);
  color: #fff3c4;
  font-size: 0.7rem;
}

.st-reaction-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 6px;
}

.st-target-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 6px;
}

.st-skip-btn {
  align-self: flex-end;
  padding: 5px 14px;
  border-radius: 5px;
  border: 1px solid rgba(212, 196, 162, 0.5);
  background: rgba(36, 42, 54, 0.9);
  color: #ebe0c8;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.12s ease, background-color 0.12s ease;
}

.st-skip-btn:hover {
  border-color: rgba(243, 217, 153, 0.82);
  background: rgba(54, 62, 78, 0.95);
  color: #fff6dc;
}

.st-teammate-wait-box {
  align-items: center;
  text-align: center;
}

.st-teammate-wait-box__label {
  font-size: 0.78rem;
  font-weight: 700;
  color: #f3e4c4;
}

.st-teammate-wait-box__seats {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

.st-result-order-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 8px;
  border: 1.5px solid rgba(114, 72, 152, 0.55);
  background: linear-gradient(180deg, rgba(42, 29, 54, 0.94), rgba(26, 20, 36, 0.96));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  color: #f6eefc;
}

.st-result-order-box__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.st-result-order-box__title {
  font-size: 0.86rem;
  font-weight: 800;
  color: #f9e6b8;
  letter-spacing: 0.01em;
}

.st-result-order-box__count {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(74, 178, 108, 0.24);
  border: 1px solid rgba(124, 214, 152, 0.65);
  color: #b4f7c9;
  font-size: 0.7rem;
  font-weight: 800;
  white-space: nowrap;
}

.st-result-order-box__hint {
  margin: 0;
  font-size: 0.74rem;
  line-height: 1.4;
  color: #ddd2ea;
}

.st-result-order-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.st-result-order-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 11px;
  border-radius: 7px;
  border: 1px solid rgba(212, 184, 118, 0.42);
  background: linear-gradient(135deg, rgba(66, 42, 90, 0.86), rgba(38, 28, 54, 0.94));
  color: #fff8ea;
  text-align: left;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.14s ease, box-shadow 0.14s ease;
}

.st-result-order-btn:hover {
  transform: translateY(-1px);
  border-color: rgba(246, 218, 146, 0.9);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
}

.st-result-order-btn--fight {
  border-color: rgba(226, 112, 100, 0.55);
  background: linear-gradient(135deg, rgba(96, 36, 38, 0.88), rgba(44, 24, 28, 0.95));
}

.st-result-order-btn--evade {
  border-color: rgba(98, 186, 146, 0.55);
  background: linear-gradient(135deg, rgba(32, 74, 60, 0.88), rgba(22, 42, 36, 0.95));
}

.st-result-order-btn--investigate {
  border-color: rgba(232, 178, 86, 0.58);
  background: linear-gradient(135deg, rgba(84, 62, 26, 0.88), rgba(40, 31, 18, 0.95));
}

.st-result-order-btn__thumb {
  width: 40px;
  height: 50px;
  border-radius: 4px;
  object-fit: cover;
  object-position: center 22%;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.22);
}

.st-result-order-btn__thumb--token {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  object-fit: contain;
  border: none;
}

.st-result-order-btn__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.st-result-order-btn__meta {
  display: flex;
  align-items: center;
  gap: 5px;
}

.st-result-order-btn__kind {
  font-size: 0.64rem;
  font-weight: 800;
  color: #f4d996;
  letter-spacing: 0.02em;
}

.st-result-order-btn__title {
  font-size: 0.88rem;
  font-weight: 800;
  color: #fff8eb;
  line-height: 1.25;
}

.st-result-order-btn__sub {
  font-size: 0.72rem;
  font-weight: 500;
  color: #dfd6e8;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.st-result-order-btn__cta {
  flex-shrink: 0;
  padding: 4px 9px;
  border-radius: 5px;
  background: rgba(243, 217, 153, 0.16);
  border: 1px solid rgba(243, 217, 153, 0.48);
  color: #fbe6b2;
  font-size: 0.72rem;
  font-weight: 800;
  white-space: nowrap;
}

@media (max-width: 1100px) {
  .skill-test-focus-wrapper {
    padding: 54px 16px 80px;
  }
  .st-card-pane {
    flex: 0 0 150px;
  }
  .st-target-card :deep(.card) {
    width: 150px !important;
  }
}
</style>
