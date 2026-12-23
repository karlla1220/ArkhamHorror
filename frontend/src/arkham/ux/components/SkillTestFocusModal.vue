<script lang="ts" setup>
import { encounterBack, playerBack } from '@/arkham/cardArt'
// The face each card shows (an unrevealed location, a completed act's resolved side): entityFace's rule.
import { cardOnFace } from '@/arkham/interpreter/entityFace'
import FocusStage from '@/arkham/ux/components/FocusStage.vue'
import MinimizedPill from '@/arkham/ux/components/MinimizedPill.vue'
import LineIcon from '@/arkham/ux/components/LineIcon.vue'
import HybridCard from '@/arkham/ux/components/HybridCard.vue'
import CardSheet from '@/arkham/ux/components/CardSheet.vue'
import MuteSkipButton from '@/arkham/ux/components/MuteSkipButton.vue'
import MutedCardsChip from '@/arkham/ux/components/MutedCardsChip.vue'
import { passNotice } from '@/arkham/muteCard'
import { BellSlashIcon } from '@heroicons/vue/20/solid'
import { useFinePointer } from '@/arkham/composables/useLayout'
import WideCardTile from '@/arkham/ux/components/WideCardTile.vue'
import TriggerRow from '@/arkham/ux/components/TriggerRow.vue'
import { computed, inject, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AbilityButton from '@/arkham/ux/components/AbilityButton.vue'
import Card from '@/arkham/ux/components/Card.vue'
import ChaosBagView from '@/arkham/ux/components/ChaosBag.vue'
import SkillTestDuel from '@/arkham/ux/components/SkillTestDuel.vue'
import ModifierChip from '@/arkham/ux/components/ModifierChip.vue'
import Question from '@/arkham/ux/components/Question.vue'
import Token from '@/arkham/ux/components/Token.vue'
import { artCrop, cardArt, cardImage, portraitThumb, sealArtCrop, sourceCardCode, thumbOf } from '@/arkham/cardImages'
import { withParticle } from '@/arkham/particle'
import { isCollectionSearch } from '@/arkham/collectionSearch'
import { useActionHub, useTableStatus } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useFitLine } from '@/arkham/composables/useFitLine'
import { useDebug } from '@/arkham/debug'
import { formatContent, imgsrc } from '@/arkham/helpers'
import { signedValue } from '@/arkham/skillTestPlayback'
import { chanceOfSuccess } from '@/arkham/chaosBagOdds'
import {
  buildScenarioSymbolTokenReference,
  hiddenPerils,
  resolvePromptHeader,
  skillTestResolving,
  choicesOf,
  choicesForEntity,
  reactionStackOf,
  stackHeaderKey,
  interpretSeatOf,
  pointsAtHidden,
  resolvesHiddenPeril,
  type InterpretedChoice,
  type Surface,
} from '@/arkham/interpreter'
import {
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
  type AbilityLabel,
  type AbilityMessage,
  type Message,
} from '@/arkham/types/Message'
import { cannotCommitCardsToWords, type Modifier } from '@/arkham/types/Modifier'
import {
  chaosTokenEffectParts,
  type SkillTest,
} from '@/arkham/types/SkillTest'
import { useDbCardStore } from '@/stores/dbCards'
import { useCardStore } from '@/stores/cards'
import { skillTestCause } from '@/arkham/skillTestCause'
import { useSkillTestIntro } from '@/arkham/composables/useSkillTestIntro'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { skillTestKeywords } from '@/arkham/interpreter/enemyKeywords'
import { asCardCode } from '@/arkham/types/Card'
import { onTestStep, seatDoing, seatMirrorRows } from '@/arkham/seatWaiting'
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
// A Peril card another seat resolves: its test is everyone's to see, the card is not (a back).
const perils = computed(() => hiddenPerils(props.game, props.playerId, solo?.value))
const switchInvestigator = inject<((playerId: string) => void)>('switchInvestigator')
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
// uiLock taken by this screen's own playback of a draw (below): it holds the question, not this screen.
const reelLock = ref(false)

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
// A skill's colour (tokens.css), lifted toward white so it reads on the dark stage.
const SKILL_COLORS = new Set(['willpower', 'intellect', 'combat', 'agility'])
const skillColorVar = (sk: string) => (SKILL_COLORS.has(sk) ? `var(--${sk})` : undefined)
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

// This seat's investigator: its muted cards (🔕) are listed in the header, the hand being out of sight.
const seatInvestigatorId = computed(
  () => Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)?.id ?? null,
)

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
// This seat was asked something that is not the test's (an act's objective, a card's own
// prompt, a reaction to an enemy defeated): it is answered where it would be outside a
// test, with the test folded meanwhile.
// Asked at all, not "has choices": an amount to name (Crystal Pendulum) has none, and the test
// stayed open over the choice window that asks it.
const ownElsewhere = computed(
  () => Boolean(props.game.question?.[props.playerId]) && hub.value.surface !== 'skillTest' && !yieldedToNestedAction.value,
)
const asPill = computed(() => watchingOnly.value || ownElsewhere.value)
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

const startSkillTestChoice = computed(() => choicesOf(hub.value, 'startTest')[0] ?? null)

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
      portrait: portraitThumb(inv.cardCode, '', 34),
      hasQuestion: true,
    }))
})

const applyResultsAction = computed(() => choicesOf(hub.value, 'applyResults')[0]?.index ?? -1)
const startSkillTestAction = computed(() => startSkillTestChoice.value?.index ?? -1)

// Commit and uncommit choices as the interpreter reads them (Fast card plays are PhaseAndReactionDock's).
const availableCommitChoices = computed(() => choicesOf(hub.value, 'commit'))
const uncommitChoices = computed(() => choicesOf(hub.value, 'uncommit'))
const committedCards = computed(() => props.skillTest.committedCards)

/* The commit as one grid (AGENTS.md, Screen rules: cards chosen as cards, no shift): every
 * card that is in the test or can go in, the committed ones checked. A card keeps its place
 * when one goes in or comes out, whoever's: the order is read from state alone (this seat's
 * cards first, so another seat's commit adds at the end; then seat order, name and id), never
 * from which group it is in, and each slot is keyed by its card. A committed card is a button
 * only when the engine offers to take it back (uncommit); an uncommit whose card the test does
 * not list still gets a slot, so no choice is lost. */
const commitSlots = computed(() => {
  const uncommitByCard = new Map(uncommitChoices.value.map((c) => [c.targetRef?.cardId ?? c.targetRef?.id, c]))
  // Another seat's commit carries its committer's portrait: two copies of one card read apart.
  const committerPortrait = (cardId: string) => {
    const committer = props.game.investigators[props.skillTest.committedBy[cardId] ?? '']
    return committer && committer.playerId !== props.playerId ? portraitThumb(committer.cardCode, '', 50) : null
  }
  const slots = committedCards.value.map((card) => {
    const contents = Cards.toCardContents(card)
    const uncommit = uncommitByCard.get(contents.id) ?? null
    uncommitByCard.delete(contents.id)
    return {
      // Keyed by card in both groups, so a card committed or taken back slides between them.
      key: `card-${contents.id}`,
      cardId: contents.id as string | null,
      code: contents.cardCode,
      committed: true,
      item: uncommit,
      portrait: committerPortrait(contents.id),
    }
  })
  for (const item of uncommitByCard.values()) {
    slots.push({ key: `in-${item.index}`, cardId: null, code: item.targetRef?.cardCode ?? '', committed: true, item, portrait: null })
  }
  for (const item of availableCommitChoices.value) {
    slots.push({ key: `card-${item.targetRef?.cardId ?? item.targetRef?.id ?? `hand-${item.index}`}`, cardId: null, code: item.targetRef?.cardCode ?? '', committed: false, item, portrait: null })
  }
  // Whose card: the committer's seat for a card in the test, this seat's for one in its hand.
  const order = props.game.playerOrder ?? []
  const mine = Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)?.id ?? ''
  const seatOf = (slot: (typeof slots)[number]) => {
    const id = slot.key.slice('card-'.length)
    const owner = slot.committed ? (props.skillTest.committedBy[id] ?? mine) : mine
    if (owner === mine) return -1
    const at = order.indexOf(owner)
    return at === -1 ? order.length : at
  }
  const name = (code: string) => lookupCardName(dbCards, code, code)
  return slots.sort((a, b) => seatOf(a) - seatOf(b) || name(a.code).localeCompare(name(b.code)) || a.key.localeCompare(b.key))
})

/* Each committed card's own share of the icons, for the playback to step the number by:
 * its printed icons that match the test (a wild counts, a wild-minus takes one). Only when
 * those add up to the backend's icon value exactly; otherwise (an icon an effect added or
 * took away) no card gets a share, and the playback moves the number evenly. */
const cardStore = useCardStore()
const committedIconValues = computed<Map<string, number> | null>(() => {
  const r = skillTestResults.value
  if (!r) return null
  const tested = new Set<string>(props.skillTest.skills)
  const values = new Map<string, number>()
  for (const card of committedCards.value) {
    const { id, cardCode } = Cards.toCardContents(card)
    const def = cardStore.cards.find((d) => d.cardCode === cardCode)
    if (!def) return null
    values.set(
      id,
      def.skills.reduce(
        (n, icon) =>
          n + (icon.tag === 'WildIcon' ? 1 : icon.tag === 'WildMinusIcon' ? -1 : tested.has(icon.contents) ? 1 : 0),
        0,
      ),
    )
  }
  const sum = [...values.values()].reduce((a, b) => a + b, 0)
  return sum === r.skillTestResultsIconValue ? values : null
})

// Single Focus Surface rule: hide SkillTest modal while Revelation/DrawSpotlight (`uiLock`),
// StorySpotlight, DamageSoakModal, card reveal, or a dedicated screen owns focus.
const hasStorySpotlight = computed(() =>
  Boolean(findStoryCardRead(props.game, props.playerId) || findStoryCardChoiceRead(props.game, props.playerId)),
)
// Folded away (not even a pill) while a surface that is not the test's owns the screen,
// and once the test is applying its results: what follows plays on the board.
const SURFACES_OVER_TEST = new Set<Surface>(['damageAssignment', 'dedicatedScreen', 'cardReveal', 'agendaAct'])
const modalVisible = computed(
  () =>
    (reelLock.value || (!skillTestResolving(props.game) && !uiLock.value)) &&
    !hasStorySpotlight.value &&
    !SURFACES_OVER_TEST.has(hub.value.surface),
)

// When a mid-test reaction triggers a nested action (e.g. Ursula Downs free Investigate),
// collapse the outer SkillTest modal into a non-blocking status pill so the map,
// ActionCommandDock, HandFan, and TargetPromptBar are unobstructed.
const yieldedToNestedAction = computed(
  () => hub.value.surface === 'actions',
)

/* "Spend 1 resource: +2 combat for this test (limit 3)" and the like: fast
 * abilities of this seat's own cards offered during the test. They raise the
 * numbers above, so they sit with them as buttons, each with its cost and how many
 * uses are left, rather than in the reaction list. */
const stack = computed(() => reactionStackOf(hub.value))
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
  return stack.value.fasts.flatMap((item) => {
    if (!item.sourceRef || !PUMP_SOURCES.has(item.sourceRef.kind)) return []
    const ability = (item.message as { ability?: Ability }).ability
    if (!ability) return []
    const cost = (ability.type as { cost?: Parameters<typeof formatCost>[0] }).cost
    const limit = ability.limit && ['PerTest', 'PerTestOrAbility'].includes(ability.limit.per) ? ability.limit.count : null
    return [{
      item,
      name: withLevel(formatChoiceTitle(item, props.game, dbCards, t), ability.cardCode),
      image: resolveEntityThumbnailUrl(props.game, item.sourceRef, 45),
      art: resolveEntityOverlayImageId(props.game, item.sourceRef),
      cost: cost ? formatCost(cost, t) : '',
      used: mine?.usedAbilityTimes?.[abilityUseKey(ability.source, ability.index)] ?? 0,
      limit,
    }]
  })
})
const pumpIndexes = computed(() => new Set(pumps.value.map((p) => p.item.index)))

/* Whom this test waits on (B): another seat -- the tester included -- deciding a
 * reaction, a forced or a fast trigger within it, or anything other than the commit
 * window every seat has during a test. Who, what, and the options in front of them,
 * read-only; nothing that points at a hand or a deck. Its triggers are the very rows the
 * chooser sees (TriggerRow), all of them, in the box's own place: the screens match. The engine
 * asks several seats at once, though: with something of its own to answer, that comes first and
 * the others' follow in short rows, so this seat's choice is never pushed off the screen. */
const answersHere = computed(() => midTestReactions.value.length > 0 || midTestTargetChoices.value.length > 0)
const tableStatus = useTableStatus(() => props.game, () => props.playerId)
const waitingSeats = computed(() =>
  tableStatus.value.seatQuestions
    .filter(
      (s) =>
        !s.isCurrentPlayer &&
        s.choiceCount > 0 &&
        !onTestStep(s),
    )
    .flatMap((s) => {
      const inv = s.investigatorId ? props.game.investigators[s.investigatorId] : null
      if (!inv) return []
      const choices = interpretSeatOf(props.game, s.playerId).allChoices
      const triggers = answersHere.value || pointsAtHidden(choices) || resolvesHiddenPeril(perils.value, props.game, s.playerId) ? [] : choices.filter((c) => c.kind === 'trigger')
      return [{
        playerId: s.playerId,
        name: localizedInvestigatorName(inv.name.title),
        portrait: portraitThumb(inv.cardCode, '', 44),
        doing: seatDoing(props.game, s, perils.value, t),
        committing: choices.some((c) => c.kind === 'commit' || c.kind === 'uncommit'),
        triggers,
        rows: triggers.length > 0 ? [] : seatMirrorRows(props.game, s.playerId, perils.value, t, dbCards, 42).slice(0, 5),
      }]
    }),
)

// Reactions / Forced / Fast / Skip triggers occurring during the Skill Test (e.g. Wendy Adams ST.3 cancel & redraw).
const midTestReactions = computed<InterpretedChoice[]>(() => [
  ...stack.value.forced,
  ...stack.value.reactions,
  ...stack.value.objectives,
  ...stack.value.fasts.filter((item) => !pumpIndexes.value.has(item.index)),
  ...stack.value.other,
])
const midTestSkipChoice = computed(() => stack.value.skipChoice)
// The skip moves the test on, as drawing the token does: it lives in the pinned footer.
const hasMidTestReactionPanel = computed(() => midTestReactions.value.length > 0)

const midTestReactionHeader = computed(() => t(stackHeaderKey(stack.value)))

// Mid-test target/cost prompts (e.g. Wendy Adams's HandDiscardCost 1 #any after triggering her reaction).
const midTestTargetChoices = computed(() => choicesOf(hub.value, 'target', 'fallback'))

const midTestTargetHeader = computed(() =>
  resolvePromptHeader(hub.value, props.game, dbCards, t, {
    choices: midTestTargetChoices.value,
    defaultStyle: 'target',
  }),
)

/* While a seat -- this one or another -- answers something within the test, what went into it
 * steps back: small cards on one line, and the choice has the room. The same on every seat, as
 * it is read from every seat's question. Never while cards can still go in or come out here. */
const committedSmall = computed(
  () =>
    availableCommitChoices.value.length === 0 &&
    uncommitChoices.value.length === 0 &&
    (answersHere.value || waitingSeats.value.some((w) => !w.committing)),
)
// The cards shrink (and grow back) from where they stood: measured before and after, then played.
watch(committedSmall, async () => {
  const box = committedBoxEl.value
  if (!box || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const parts = [...box.querySelectorAll<HTMLElement>('.st-commit-slot, .st-source-mod')]
  const from = parts.map((el) => el.getBoundingClientRect())
  const height = box.offsetHeight
  await nextTick()
  const timing = { duration: 320, easing: 'cubic-bezier(0.3, 0.8, 0.3, 1)' }
  box.animate([{ height: `${height}px` }, { height: `${box.offsetHeight}px` }], timing)
  parts.forEach((el, i) => {
    const to = el.getBoundingClientRect()
    if (!to.width) return
    el.animate(
      [
        { transformOrigin: '0 0', translate: `${from[i].left - to.left}px ${from[i].top - to.top}px`, scale: String(from[i].width / to.width) },
        { transformOrigin: '0 0', translate: '0px 0px', scale: '1' },
      ],
      timing,
    )
  })
})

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

/* Touch has no hover: a tap on a card here opens the card view, whose buttons are this
 * seat's choices on that card (choicesForEntity), so a commit is one more tap. A mouse
 * keeps the hover overlay and answers on click, as before. Screen state only. */
const finePointer = useFinePointer()
const sheet = ref<{ code: string; ids: (string | null | undefined)[]; eyebrow: string } | null>(null)
const sheetChoices = computed(() => (sheet.value ? choicesForEntity(hub.value, ...sheet.value.ids) : []))
function openSheet(code: string | null | undefined, ids: (string | null | undefined)[], eyebrow = '') {
  if (code) sheet.value = { code, ids, eyebrow }
}
/* A commit slot: a click answers with a mouse; a tap opens the card view. */
function pressSlot(slot: { code: string; cardId: string | null; item: InterpretedChoice | null }) {
  if (finePointer.value) {
    if (slot.item) choose(slot.item.index)
    return
  }
  openSheet(slot.code, [slot.cardId, slot.item?.targetRef?.cardId, slot.item?.targetRef?.id])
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

const perilCard = (cardId: string | null | undefined) => perils.value.some((p) => p.cardId === cardId)
const targetCardId = computed(() => {
  const id = props.skillTest.targetCard ?? (isConcealed.value ? null : props.skillTest.sourceCard)
  return perilCard(id) ? null : id
})
const perilTest = computed(() => perilCard(props.skillTest.targetCard) || perilCard(props.skillTest.sourceCard))
const targetCard = computed(() => (targetCardId.value ? props.game.cards[targetCardId.value] : null))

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
  if (props.skillTest.sourceCard === props.skillTest.targetCard || perilCard(props.skillTest.sourceCard)) return null
  const card = props.game.cards[props.skillTest.sourceCard]
  if (targetCard.value === card) return null
  return card
})

/* The target enemy's keywords that answer this test (보복 on a fight, 경계 on an evade), under
 * the cause line so they are read before the tokens. A modifier on the enemy or on the tester
 * may grant, remove or switch one off. */
const targetKeywords = computed(() => {
  const enemy =
    swarmEnemy.value ??
    Object.values(props.game.enemies).find((e) => e.cardId === props.skillTest.targetCard)
  if (!enemy) return []
  const printed = cardStore.cards.find((d) => d.cardCode === enemy.cardCode)?.keywords ?? []
  return skillTestKeywords(props.skillTest.action, printed, enemy.exhausted, [
    ...enemy.modifiers,
    ...(testedInvestigator.value?.modifiers ?? []),
  ])
})

// Why this test is happening: the header line the intro flies the cause into.
const introState = useSkillTestIntro()
const cause = computed(() => skillTestCause(props.game, props.skillTest, dbCards, perils.value, t('hud.peril.card')))
const causeTargetName = computed(() => {
  if (!targetCard.value) return ''
  const name = lookupCardName(dbCards, asCardCode(targetCard.value))
  return name === cause.value.name ? '' : name
})
/* The cause as one sentence of seals (AGENTS.md, Screen rules: the log's Journal Ink & Seal
 * refs): "[.45 자동 권총]으로 [구울 사제] 전투", "[움켜쥐는 손] 폭로". Each name opens its card view, so
 * with two cards it is plain which one a press opens. */
const causeTarget = computed(() => {
  if (!targetCard.value || !causeTargetName.value) return null
  const code = asCardCode(targetCard.value)
  return { code, name: causeTargetName.value, image: thumbOf(cardImage(code), 150), crop: sealArtCrop(dbCards.getDbCard(code.replace(/^c/, ''))?.type_code, code) }
})
const causeSeal = computed(() =>
  cause.value.art
    ? { code: cause.value.art, name: cause.value.name, image: cause.value.image ? thumbOf(cause.value.image, 150) : null, crop: sealArtCrop(dbCards.getDbCard(cause.value.art.replace(/^c/, ''))?.type_code, cause.value.art) }
    : null,
)
const causeVerb = computed(() =>
  cause.value.kind === 'action' && props.skillTest.action
    ? t(`hud.skillTest.actionName.${props.skillTest.action}`, props.skillTest.action)
    : t(`hud.skillTest.cause.${cause.value.kind}`),
)
/* The sentence's order is the language's ("[구울 사제] 전투", "Fight [Ghoul Priest]"): the strings place
 * the names. An effect's label ("Revelation") follows its card in every language. */
const causeRefs = computed(() => ({
  source: causeSeal.value ?? { code: null, name: cause.value.name, image: null, crop: '' },
  ...(causeTarget.value ? { target: causeTarget.value } : {}),
}))
const causeKey = computed(() => {
  const line = cause.value.kind === 'action' ? 'action' : 'effect'
  return `hud.skillTest.causeSentence.${line}${causeTarget.value ? 'With' : ''}`
})

// One line where the head is wide enough for it at a phone's size (a fold, a desktop); a phone wraps it.
const causeLineEl = ref<HTMLElement | null>(null)
useFitLine(causeLineEl, () => [cause.value.name, causeTargetName.value, causeVerb.value].join(' '), () => 16.8)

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
// The tokens the duel row shows: the test's, or the one drawn and still in its window.
const duelTokensOf = (g: Game) => (g.skillTestChaosTokens.length > 0 ? g.skillTestChaosTokens : g.focusedChaosTokens)
const duelTokens = computed(() => duelTokensOf(props.game))
const committedBoxEl = ref<HTMLElement | null>(null)
// The duel's playback: "continue" waits for it, and the stamp shows when it has played.
const duelPlaying = ref(false)
const duelVerdict = ref<'success' | 'failure' | null>(null)
// A reel is turning: the drawn face isn't told yet (its effect row waits for the landing).
const duelReeling = ref(false)
/* A draw this screen shows is played before anything it led to: the update bringing the
 * tokens takes uiLock before Game.vue applies it (beforeApply), so its question waits off
 * the board as behind a reveal, and this screen stays up even if the test already moved on
 * to applying its results, until the reels have landed and the verdict has played.
 * Otherwise a choice asked with the token (Dexter Drake's elder sign) comes over a reel
 * still turning, or with the screen gone and the face it is about never seen. */
function setReelLock(on: boolean) {
  if (on && !uiLock.value) uiLock.value = reelLock.value = true
  else if (!on && reelLock.value) uiLock.value = reelLock.value = false
}
const duelEl = ref<unknown>(null)
const beforeApply = inject<Set<(next: Game) => void>>('beforeApply', new Set())
function holdForDraw(next: Game) {
  const shown = new Set(duelTokens.value.map((tk) => tk.id))
  // Only a duel on screen plays the draw (not a pill, not a minimised stage).
  if (!duelEl.value || !duelTokensOf(next).some((tk) => !shown.has(tk.id))) return
  setReelLock(true)
  // Nothing to play (reduced motion): let go once the duel has had its look.
  void nextTick(() => {
    if (!duelReeling.value && !duelPlaying.value) setReelLock(false)
  })
}
beforeApply.add(holdForDraw)
let lingering: ReturnType<typeof setTimeout> | undefined
watch(
  () => duelReeling.value || duelPlaying.value,
  (busy) => {
    clearTimeout(lingering)
    if (busy) return
    // A verdict just played and the screen folds once let go (the test is applying its
    // results): a beat to read it first.
    if (props.game.skillTestResults && skillTestResolving(props.game)) lingering = setTimeout(() => setReelLock(false), 1200)
    else setReelLock(false)
  },
  { flush: 'sync' },
)
onBeforeUnmount(() => {
  beforeApply.delete(holdForDraw)
  clearTimeout(lingering)
  setReelLock(false)
})
const skillNamesLabel = computed(() => skills.value.map(skillNameLabel).join(' / '))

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
  // The token in its reveal window (Wendy's reaction) is drawn too: its effect shows while she decides.
  if (focusedInMedallion.value) for (const tk of focusedChaosTokens.value) set.add(tk.face)
  return set
})

// The effects of the faces drawn in this test, and only those: the full list is the bag's
// (the game bar's chaos bag and the scenario's symbol strip), not this screen's.
const tokenEffects = computed(() => {
  const scenario = props.game.scenario
  const baseEntries = buildScenarioSymbolTokenReference(props.game, scenario, dbCards, t, te)
    .filter((entry) => revealedFaceSet.value.has(entry.face))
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

// The chance this test succeeds, until a token is drawn. Opt-in per test, as in the game
// bar's bag: seeing the odds should be a deliberate act.
const showOdds = ref(false)
watch(() => props.skillTest.id, () => { showOdds.value = false })
const oddsPercent = computed(() => {
  const b = props.skillTest.valueBreakdown
  if (!b || revealedFaceSet.value.size > 0 || props.game.skillTestResults) return null
  return Math.round(chanceOfSuccess(b, b.skillValue, b.difficulty) * 100)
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

// The card a modifier comes from; a Peril card hidden from this seat is not named.
const modifierCode = (mod: Modifier) => {
  const code = mod.card ? Cards.toCardContents(mod.card).cardCode : sourceCardCode(mod.source, props.game)
  return perils.value.some((p) => cardArt(p.cardCode) === cardArt(code ?? '')) ? null : code
}

/* The modifiers that add a number to the tested skill. They stand at the head of the
 * commit row as sources -- their card and their value -- like the committed cards, and
 * leave the chip row. Each states its own value; nothing is worked out here. */
const skillMods = computed(() => {
  const tested = new Set<string>(props.skillTest.skills)
  return modifiers.value.flatMap((mod, i) => {
    const ty = mod.type
    if (!('tag' in ty)) return []
    const value =
      ty.tag === 'SkillModifier' && tested.has(ty.skillType) ? ty.value
      : ty.tag === 'AnySkillValue' ? ty.contents
      : ty.tag === 'ActionSkillModifier' && ty.action === props.skillTest.action && tested.has(ty.skillType) ? ty.value
      : null
    if (!value) return []
    const code = modifierCode(mod)
    if (!code) return []
    return [{ key: `mod-${i}`, code, value, mod }]
  })
})
// A modifier chip's crop: the card's art, as the cause's thumbnail crops it.
const modArtStyle = (code: string) => {
  const at = artCrop(dbCards.getDbCard(code.replace(/^c/, ''))?.type_code, code)
  return { objectPosition: at, transformOrigin: at }
}
// The rest as chips. One for a skill this test doesn't use (Dr. Milan's +1 intellect in a
// combat test) stays: it says the modifier is there and doesn't count here.
/* A fight's extra damage (DamageDealt) joins the keyword rows: what success does, its source
 * card as a seal. Only the modifiers the backend applied are here -- one whose condition is not
 * met (Machete with two enemies engaged) is not sent at all, so it cannot be shown off. */
const damageRows = computed(() =>
  props.skillTest.action !== 'Fight'
    ? []
    : modifiers.value.flatMap((mod) => {
        if (mod.type.tag !== 'DamageDealt') return []
        const code = modifierCode(mod)
        const seal = code
          ? { code, name: lookupCardName(dbCards, code), image: thumbOf(cardImage(code), 150), crop: sealArtCrop(dbCards.getDbCard(code.replace(/^c/, ''))?.type_code, code) }
          : null
        return [{ mod, value: mod.type.contents, seal }]
      }),
)
const chipModifiers = computed(() =>
  modifiers.value.filter((m) => !skillMods.value.some((s) => s.mod === m) && !damageRows.value.some((d) => d.mod === m)),
)

/* Where the playback starts the number so each source above can fire its own value into
 * it: the investigator's printed skill, but only when printed + the sources' values is
 * exactly the backend's skill value. Anything else (another base value, two skills, a
 * modifier not listed) gives null, and the playback starts from the backend's value as
 * it stands -- no split is made up. */
const printedSkill = computed<number | null>(() => {
  const r = skillTestResults.value
  if (!r || skillMods.value.length === 0) return null
  if (props.skillTest.baseValue.tag !== 'SkillBaseValue' || skills.value.length !== 1) return null
  const field = skills.value[0]
  if (field !== 'willpower' && field !== 'intellect' && field !== 'combat' && field !== 'agility') return null
  const printed = props.game.investigators[props.skillTest.investigator]?.[field]
  if (typeof printed !== 'number') return null
  const added = skillMods.value.reduce((n, s) => n + s.value, 0)
  return printed + added === r.skillTestResultsSkillValue ? printed : null
})

function modifierSource(mod: Modifier) {
  const code = modifierCode(mod)
  return code && mod.card ? cardArt(code) : code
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
  <template v-if="modalVisible">
    <!-- Not a minimise: the test is paused for a nested action, or it is someone else's to watch. -->
    <MinimizedPill
      v-if="yieldedToNestedAction || (asPill && !watchExpanded)"
      :title="
        yieldedToNestedAction
          ? t('hud.skillTest.pausedForAction', { title: testTitle })
          : watchingOnly
            ? `${testedInvestigatorName} · ${causeChip} ${cause.name} (${skillValue} vs ${skillTest.modifiedDifficulty})`
            : `${testTitle} (${skillValue} vs ${skillTest.modifiedDifficulty})`
      "
      :expand-label="yieldedToNestedAction ? undefined : t('hud.skillTest.expand')"
      :tone="yieldedToNestedAction ? 'muted' : 'default'"
      :order="940"
      @expand="watchExpanded = true"
    />

    <!-- Its own treatment on the shared stage: the board and hand stay live around it. -->
    <FocusStage
      v-else
      class="skill-test-focus-wrapper"
      :class="{ 'st-intro-pending': introState.pending.value }"
      variant="scene"
      :tone="duelVerdict === 'failure' ? 'threat' : 'default'"
      :z="940"
      :label="testTitle"
      :title="testTitle"
      :eyebrow="testedInvestigatorName"
      :pill-title="`${testTitle} (${skillValue} vs ${skillTest.modifiedDifficulty})`"
      :question="game.question?.[playerId]"
    >
      <template v-if="swarmEnemy || deckCardEnemy || targetCard || isConcealed || sourceCard || perilTest" #card>
        <div class="st-card-pane" @click="!finePointer && targetCard && openSheet(Cards.toCardContents(targetCard).cardCode, [targetCardId])">
          <div v-if="swarmEnemy || deckCardEnemy" class="st-target-card st-target-card--swarm">
            <img :src="playerBack()" class="card" />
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
            :card="cardOnFace(game, targetCard)"
            :revealed="true"
            playerId=""
            class="st-target-card"
          />
          <img
            v-else-if="isConcealed"
            :src="imgsrc('mini-cards/concealed-card.jpg')"
            :data-image="imgsrc('mini-cards/concealed-card.jpg')"
            class="st-target-card st-target-card--concealed"
          />
          <img v-else-if="perilTest" :src="encounterBack()" alt="" class="st-target-card st-target-card--concealed" />
          <div v-if="sourceCard" class="st-source-subcard">
            <Card :game="game" :card="cardOnFace(game, sourceCard)" :revealed="true" playerId="" />
          </div>
          <!-- A finger presses it for its card view; the card says so (FocusStage's source card wears the same). -->
          <span v-if="!finePointer && targetCard" class="fs-card-zoom st-card-zoom" :aria-label="t('hud.cardSheet.view')"><LineIcon name="zoom" /></span>
        </div>
      </template>

      <!-- The tested skill's icon before the title, in the skill's colour. -->
      <template v-if="skills.length > 0" #title-icon>
        <span
          v-for="(sk, idx) in skills"
          :key="idx"
          :class="`${sk}-icon st-title-glyph`"
          :style="{ '--st-skill': skillColorVar(sk) }"
          aria-hidden="true"
        />
      </template>

      <!-- Under the title, the cause as one sentence of seals (mockup C), as large as the head's
           width lets it be: which card a press opens is the name pressed. On a phone the card
           itself stands at the head's start (mockup D). -->
      <template #heading>
      <p v-if="cause.name" ref="causeLineEl" class="st-cause-line">
        <i18n-t :keypath="causeKey" tag="span" scope="global">
          <template v-for="(ref, slot) in causeRefs" :key="slot" #[slot]>
            <button
              type="button"
              class="seal-ref"
              :data-image-id="ref!.code ?? undefined"
              :disabled="!ref!.code"
              @click="ref!.code && openSheet(ref!.code, [])"
            ><span v-if="ref!.image" class="seal-ref__seal"><img :src="ref!.image" alt="" class="card-token-art" :style="{ '--art-crop': ref!.crop, '--art-zoom': '1.9' }" draggable="false" /></span><span class="seal-ref__name">{{ ref!.name }}</span></button>
          </template>
          <template #particle><span class="st-cause-line__word">{{ withParticle(cause.name) }}</span></template>
          <template #verb><span class="st-cause-line__verb">{{ causeVerb }}</span></template>
        </i18n-t>
      </p>
      </template>

      <!-- Two groups (screen's own rule, below): the test itself, and what there is to choose or
           wait for. Side by side where the screen is wide, one column on a phone. -->
      <div class="st-test">
        <!-- The target's keywords that answer this test: first in the body, so they have the
             column's whole width (the head beside a phone's card is ~220px). -->
        <ul v-if="targetKeywords.length > 0 || damageRows.length > 0" class="st-keywords">
          <li
            v-for="(d, i) in damageRows"
            :key="`damage-${i}`"
            class="st-keyword st-keyword--pass"
            :class="{ 'st-keyword--fired': duelVerdict === 'success', 'st-keyword--spared': duelVerdict === 'failure' }"
          >
            <button
              v-if="d.seal"
              type="button"
              class="seal-ref st-keyword__name"
              :data-image-id="d.seal.code"
              @click="openSheet(d.seal.code, [])"
            ><span v-if="d.seal.image" class="seal-ref__seal"><img :src="d.seal.image" alt="" class="card-token-art" :style="{ '--art-crop': d.seal.crop, '--art-zoom': '1.9' }" draggable="false" /></span><span class="seal-ref__name">{{ d.seal.name }}</span></button>
            <span v-else />
            <span class="st-keyword__text">{{ t('hud.skillTest.keyword.damage', { n: signedValue(d.value) }) }}</span>
            <span class="st-keyword__when">{{ t('hud.skillTest.keyword.when.pass') }}</span>
          </li>
          <li
            v-for="k in targetKeywords"
            :key="k.keyword"
            class="st-keyword"
            :class="[`st-keyword--${k.when}`, {
              'st-keyword--off': k.off,
              'st-keyword--fired': !k.off && k.when === 'fail' && duelVerdict === 'failure',
              'st-keyword--spared': !k.off && k.when === 'fail' && duelVerdict === 'success',
            }]"
          >
            <b class="st-keyword__name">{{ t(`hud.keyword.${k.keyword}.name`) }}</b>
            <span v-if="k.off" class="st-keyword__why">{{ t(`hud.skillTest.keyword.off.${k.off}`) }}</span>
            <span v-else class="st-keyword__text">{{ t(`hud.skillTest.keyword.${k.keyword}.text`) }}</span>
            <span v-if="!k.off" class="st-keyword__when">{{ t(`hud.skillTest.keyword.when.${k.when}`) }}</span>
          </li>
        </ul>
        <!-- Optional ST.1~ST.8 bar -->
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

        <!-- Skill · chaos tokens · difficulty, and the playback of a reveal (SkillTestDuel). -->
        <SkillTestDuel
          ref="duelEl"
          :game="game"
          :skillTest="skillTest"
          :chaosBag="chaosBag"
          :playerId="playerId"
          :tokens="duelTokens"
          :committedRoot="committedBoxEl"
          :printedSkill="printedSkill"
          :boosted="skillMods.length > 0 || skillTest.committedCards.length > 0"
          :drawIndex="startSkillTestAction"
          @choose="choose"
          @playing="duelPlaying = $event"
          @verdict="duelVerdict = $event"
          @reeling="duelReeling = $event"
        >
          <template #skill-label>
            <span
              v-for="(sk, idx) in skills"
              :key="idx"
              :class="`${sk}-icon st-skill-glyph`"
              :style="{ '--st-skill': skillColorVar(sk) }"
            />
            <span v-if="skills.length === 0 && skillTest.baseValue.tag === 'HalfResourcesOf'" class="st-half-resources">
              <img :src="imgsrc('tokens/resource.png')" alt="" />÷ 2
            </span>
            <span class="st-skill-name" :style="{ '--st-skill': skills.length === 1 ? skillColorVar(skills[0]) : undefined }">{{
              skillNamesLabel || (isSupportingOther ? t('hud.skillTest.theirSkill') : t('hud.skillTest.yourSkill'))
            }}</span>
          </template>
          <template v-if="debug.active" #skill-before>
            <button type="button" class="debug-stepper-button" @click="adjustDebugSkillValue($event, -1)">−</button>
          </template>
          <template v-if="debug.active" #skill-after>
            <button type="button" class="debug-stepper-button" @click="adjustDebugSkillValue($event, 1)">+</button>
          </template>
          <template #diff-label><span class="st-diff-name">{{ t('hud.skillTest.difficulty') }}</span></template>
          <template v-if="debug.active" #diff-before>
            <button
              type="button"
              class="debug-stepper-button"
              @click="createModifier({ tag: 'SkillTestTarget', contents: skillTest.id }, { tag: 'Difficulty', contents: -1 })"
            >−</button>
          </template>
          <template v-if="debug.active" #diff-after>
            <button
              type="button"
              class="debug-stepper-button"
              @click="createModifier({ tag: 'SkillTestTarget', contents: skillTest.id }, { tag: 'Difficulty', contents: 1 })"
            >+</button>
          </template>
        </SkillTestDuel>

        <!-- The verdict, in a slot that holds its height before it comes: nothing under it moves. -->
        <div class="st-verdict-slot">
          <div
            v-if="skillTestResults && duelVerdict"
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
        </div>

        <!-- Below the commit row: what comes and goes during the test. It only grows downward. -->
        <!-- The effects of the symbol tokens drawn. -->
        <div v-if="tokenEffects.length > 0 && !duelReeling" class="st-token-effects">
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

        <!-- The bag: its contents, odds, and a RevealAndChoose tree; the tokens drawn are the row's above. -->
        <div class="st-chaos-center">
          <ChaosBagView
            :game="game"
            :chaosBag="chaosBag"
            :skillTest="skillTest"
            :playerId="playerId"
            revealedElsewhere
            @choose="choose"
          />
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

        <!-- Active Modifiers -->
        <div v-if="chipModifiers.length > 0" class="st-modifiers-row">
          <div
            v-for="(modifier, idx) in chipModifiers"
            :key="idx"
            class="st-modifier-pill"
            :data-image-id="modifierSource(modifier)"
            data-card-overlay-above="true"
            @click="!finePointer && openSheet(modifierSource(modifier), [])"
          >
            <span v-if="modifier.type.tag === 'CannotCommitCards'">
              {{ cannotCommitCardsToWords(modifier.type) }}
            </span>
            <ModifierChip v-else :display="describeModifier(modifier)" variant="rail" />
          </div>
        </div>
      </div>

      <div class="st-choose">
        <!-- What goes into the skill, one row: the modifiers adding to it (skillMods), the committed
             cards (raised and checked), then the hand cards that can go in (lowered). A modifier is
             a round chip of its card's art, not a card, so it can't be read as a card committed from
             the hand when the same card is also in a hand. The duel fires a shot from each source:
             a .st-source-mod with its value, then each committed .card-row-card. -->
        <div v-if="commitSlots.length > 0 || skillMods.length > 0" ref="committedBoxEl" class="st-committed-box" :class="{ 'st-committed-box--small': committedSmall }">
          <div class="st-commit-hand-list">
            <div v-if="skillMods.length > 0" key="mods" class="st-source-mods">
              <div
                v-for="m in skillMods"
                :key="m.key"
                class="st-source-mod"
                @click="!finePointer && openSheet(m.code, [])"
                :data-value="m.value"
                :title="`${lookupCardName(dbCards, m.code, m.code)} ${signedValue(m.value)}`"
              >
                <span class="st-source-mod__frame">
                  <img
                    :src="cardImage(m.code)"
                    alt=""
                    class="st-source-mod__art"
                    :style="modArtStyle(m.code)"
                    draggable="false"
                  />
                </span>
                <span class="st-source-mod__value" :class="{ 'st-source-mod__value--neg': m.value < 0 }">
                  {{ signedValue(m.value) }}
                </span>
              </div>
            </div>
            <div
              v-for="slot in commitSlots"
              :key="slot.key"
              class="st-commit-slot"
              :data-value="slot.cardId ? committedIconValues?.get(slot.cardId) : undefined"
              :class="{
                'card-row-card': slot.committed,
                'st-commit-slot--in': slot.committed,
                'st-commit-slot--removable': slot.committed && slot.item,
                'st-commit-slot--fixed': slot.committed && !slot.item,
              }"
            >
              <HybridCard
                :code="slot.code"
                :name="slot.item && !slot.committed ? formatChoiceTitle(slot.item, game, dbCards, t) : undefined"
                :image="slot.item ? resolveEntityThumbnailUrl(game, slot.item.targetRef, 130) ?? undefined : undefined"
                :selected="slot.committed"
                :title="slot.committed && slot.item ? t('hud.skillTest.uncommit') : undefined"
                :tabindex="slot.item || !finePointer ? undefined : -1"
                @click="pressSlot(slot)"
              />
              <img v-if="slot.portrait" :src="slot.portrait" alt="" class="st-commit-slot__by" />
              <!-- What a click does, on hover: + puts it in, − takes it back. -->
              <span v-if="slot.item" class="st-commit-slot__mark" aria-hidden="true">{{ slot.committed ? '−' : '+' }}</span>
            </div>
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
            <TriggerRow v-for="item in midTestReactions" :key="item.index" :game="game" :item="item" @choose="choose" />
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
              :image="resolveEntityThumbnailUrl(game, item.targetRef ?? item.sourceRef, 130)"
              :kind="(item.targetRef ?? item.sourceRef)?.kind"
              :overlay-id="resolveEntityOverlayImageId(game, item.targetRef ?? item.sourceRef)"
              @mouseenter="highlight.setHoverIds(item.highlightIds)"
              @mouseleave="highlight.clearHover()"
              @click="choose(item.index)"
            />
          </div>
        </div>

        <!-- B: another seat deciding something within this test -->
        <div v-for="w in waitingSeats" :key="`wait-${w.playerId}`" class="st-waitbox">
          <div class="st-waitbox__head">
            <span class="st-waitbox__ring"><img :src="w.portrait" alt="" /></span>
            <b>{{ w.name }}</b>
            <span class="st-waitbox__doing">{{ w.doing }}</span>
            <span v-if="w.triggers.length > 1" class="st-reaction-box__count">{{ w.triggers.length }}</span>
          </div>
          <!-- inert: theirs to answer. -->
          <div v-if="w.triggers.length > 0" class="st-reaction-list st-waitbox__triggers" inert>
            <TriggerRow v-for="item in w.triggers" :key="item.index" :game="game" :item="item" />
          </div>
          <div v-if="w.rows.length > 0" class="st-waitbox__rows">
            <div v-for="row in w.rows" :key="row.key" class="st-waitbox__row">
              <img v-if="row.image" :src="row.image" alt="" />
              <span v-html="row.title" />
            </div>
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

        <div class="st-embedded-question">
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
      </div>

      <template v-if="startSkillTestAction !== -1 || applyResultsAction !== -1 || pumps.length > 0 || midTestSkipChoice" #actions>
        <!-- Primary Action Bar (div, not footer, to avoid base.css global fixed footer rule!) -->
        <!-- Boosts live in the pinned footer: in their window the skip is the way on. -->
        <div class="st-footer">
          <!-- The test's tools, labelled, beside the draw they are about: the odds, what is not asked
               (🔕: unrelated triggers, muted cards), a supporter's seats (the step bar only while debugging). -->
          <div class="st-tools-row st-foot-tools">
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
          v-if="oddsPercent !== null"
          type="button"
          class="st-tool-chip st-odds-chip"
          :class="{ 'st-tool-chip--open': showOdds }"
          @click="showOdds = true"
        >
          {{ showOdds ? t('hud.skillTest.oddsChip', { percent: oddsPercent }) : t('gameBar.chaosBagStats.showOdds') }}
        </button>
        <MutedCardsChip v-if="seatInvestigatorId" :game="game" :playerId="playerId" :investigatorId="seatInvestigatorId" placement="bottom" />

        <button
          v-if="debug.active"
          type="button"
          class="st-icon-btn"
          :title="t('hud.skillTest.showSteps')"
          @click="showSteps = !showSteps"
        >
          ST
        </button>
          </div>
          <!-- A muted card's window passed in this test: said here, above the draw, and taken back
               from here before any token is drawn (the draw, an answer, ends it). -->
          <div v-if="passNotice.inTest && passNotice.undoable && passNotice.cards.length > 0" class="st-pass-notice">
            <BellSlashIcon class="st-pass-notice__icon" aria-hidden="true" />
            <span class="st-pass-notice__text">{{ t('hud.dock.mutedSkipped', { cards: passNotice.cards.join(', ') }) }}</span>
            <button type="button" class="st-pass-notice__undo" @click="passNotice.undo?.()">{{ t('hud.dock.mutedSkippedTakeBack') }}</button>
          </div>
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
          </div>
          <!-- The skip moves the test on as the draw does: always here, at the draw's size, its
               mute beside it on the same line (after a boost it was a small link in the boost row). -->
          <div v-if="midTestSkipChoice" class="st-footer__answer">
            <button
              type="button"
              class="st-skip-btn st-footer__skip"
              @click="choose(midTestSkipChoice.index)"
            >
              {{ formatChoiceTitle(midTestSkipChoice, game, dbCards, t) }}
            </button>
            <MuteSkipButton class="st-footer__mute" :game="game" :playerId="playerId" />
          </div>
          <button
            v-if="startSkillTestAction !== -1"
            type="button"
            class="fs-primary st-primary-btn"
            @click="choose(startSkillTestAction)"
          >
            {{ t('hud.skillTest.drawToken') }}
          </button>
          <!-- The playback explains the result, so "continue" waits for it (AGENTS.md). -->
          <button
            v-else-if="applyResultsAction !== -1 && !duelPlaying"
            type="button"
            class="fs-primary st-primary-btn"
            @click="choose(applyResultsAction)"
          >
            {{ t('hud.skillTest.continue') }}
          </button>
        </div>
      </template>
      <CardSheet
        v-if="sheet"
        :game="game"
        :code="sheet.code"
        :entity-id="sheet.ids.find(Boolean)"
        :eyebrow="sheet.eyebrow"
        :choices="sheetChoices"
        @choose="choose"
        @close="sheet = null"
      />
    </FocusStage>
  </template>
</template>

<style scoped src="@/arkham/components/debug/stepper.css"></style>
<style scoped>
.st-pumps {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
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
.st-waitbox .st-reaction-box__count {
  margin-left: auto;
}
/* The chooser's own rows, seen and not pressed (as the lead's shared choice). */
.st-waitbox__triggers {
  margin-top: 8px;
}
.st-waitbox__triggers :deep(.wide-tile) {
  filter: grayscale(0.4) brightness(0.8);
  border-style: dashed;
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
/* The skip that moves the test on stands as large as the draw and the continue beside it
   (fs-primary's size), only quieter: a skip is a real answer, not a side link. Doubled class:
   .st-skip-btn's own size comes later in this sheet. */
.st-skip-btn.st-footer__skip {
  align-self: center;
  padding: 11px 28px;
  border-radius: 8px;
  font-size: 0.96rem;
  font-weight: 800;
}
.st-pass-notice {
  flex-basis: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in oklch, var(--usable) 45%, transparent);
  background: rgba(0, 0, 0, 0.35);
  color: #ebe0c8;
  font-size: 0.85rem;
}
.st-pass-notice__icon {
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
  color: var(--usable);
}
.st-pass-notice__undo {
  flex-shrink: 0;
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid color-mix(in oklch, var(--usable) 70%, transparent);
  background: rgba(0, 0, 0, 0.35);
  color: var(--usable);
  font-weight: 700;
  cursor: pointer;
}
.st-pass-notice__undo:hover {
  background: rgba(0, 0, 0, 0.55);
}
.st-footer__mute :deep(.mute-skip-btn) {
  min-height: 44px;
  min-width: 52px;
  border-radius: 8px;
}
.st-footer__answer {
  display: flex;
  align-items: stretch;
  gap: 8px;
}
.st-pumps__title {
  font-size: 0.85rem;
  font-weight: 800;
  opacity: 0.75;
}

.st-pump {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  /* As tall as the skip and the draw: a boost is pressed as often as they are. */
  min-height: 46px;
  padding: 3px 14px 3px 3px;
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
  width: 32px;
  height: 44px;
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
  font-size: 0.95rem;
  font-weight: 700;
}

.st-pump__cost {
  font-size: 0.8rem;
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

/* On the shell's root, which carries no scope id of this file. The shell's fade-in
   animation outranks a plain opacity, so it is stopped too, or the hidden screen shows
   for 0.2s and blinks out; it plays when the class goes. Three classes to outrank
   FocusStage's scoped `.fs--scene`. */
:global(.fs.skill-test-focus-wrapper.st-intro-pending) {
  animation: none;
  opacity: 0;
  pointer-events: none;
}

/* Pinned to the top at a fixed width (the shell centres both ways and sizes to its
   content): what comes and goes during the test grows downward, so nothing above it
   moves under the pointer. */
:global(.skill-test-focus-wrapper.fs--scene),
:global(.skill-test-focus-wrapper .fs-stage) {
  align-items: flex-start;
}

/* The screen's two groups. Wide, they stand side by side: the test at the left, what there is to
   choose at the right, so a reaction or the cards to commit come without pushing the numbers and
   both fit an iPad's height unscrolled. The columns hold their widths whatever is in them. */
:global(.skill-test-focus-wrapper) {
  --fs-column-max: min(640px, 92vw);
}
@media (min-width: 1101px) {
  :global(.skill-test-focus-wrapper) {
    --fs-column-max: min(940px, 97vw - 200px);
  }
  :global(.fs.skill-test-focus-wrapper .fs-stage) {
    max-width: min(1180px, 97vw);
  }
  :global(.fs.skill-test-focus-wrapper .fs-body) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 420px);
    column-gap: 26px;
  }
  .st-test,
  .st-choose {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .st-choose {
    padding-left: 22px;
    border-left: 1px solid transparent;
  }
  .st-choose:has(> :not(.st-embedded-question), .question-choices, .modal) {
    border-left-color: color-mix(in srgb, var(--gothic-gold-bright) 22%, transparent);
  }
  .st-choose > :is(.st-reaction-box, .st-target-box, .st-waitbox) {
    margin-inline: 0;
  }
}
/* A phone: one column, in the order the test goes -- the commit row under the numbers, the
   tokens' effects, then who is asked. */
@media (max-width: 1100px) {
  .st-test,
  .st-choose {
    display: contents;
  }
  .st-choose > * {
    order: 3;
  }
  .st-choose > .st-committed-box {
    order: 1;
  }
  .st-test > :is(.st-token-effects, .st-canceled-tokens, .st-focused-tokens),
  .st-chaos-center :deep(.chaos-bag > *) {
    order: 2;
  }
  .st-test > .st-modifiers-row {
    order: 4;
  }
  .st-choose > :is(.st-abilities-row, .st-embedded-question, .st-debug-bar) {
    order: 5;
  }
}

/* A fixed height too, so the buttons stay at its foot whatever the body holds (a reaction
   box, the commit row, nothing); a long body scrolls between them. */
:global(.skill-test-focus-wrapper .fs-column) {
  width: var(--fs-column-max);
  height: min(calc(100dvh - 132px), 760px);
}

/* Pinned to the top, it stood 8px under the game bar: a breath of room above it, as a
   centred scene has. The phone's own padding (below) outranks this by order. */
:global(.fs.skill-test-focus-wrapper.fs--scene) {
  padding-top: 104px;
}

/* Drawn up under the numbers: the duel keeps room below them for its rings and sparks. */
.st-verdict-slot {
  min-height: 66px;
  margin-top: -26px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.st-cause {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 0 10px;
  border-bottom: 1px solid color-mix(in srgb, var(--gothic-gold-bright) 22%, transparent);
}

/* The cause sentence: as large as the column's width lets it be (a phone's 360px to a desk's
   640px), wrapping between names, never inside one; a rule under it as the cause row had. */
.st-cause-line {
  margin: 2px 0 0;
  font-size: clamp(1.05rem, 4.4vw, 1.45rem);
  line-height: 1.5;
  color: var(--gothic-gold-bright);
  word-break: keep-all;
  text-shadow: none;
}
.st-cause-line__word {
  color: #f2e2be;
}
.st-cause-line__verb {
  color: color-mix(in srgb, var(--gothic-gold-bright) 70%, transparent);
  font-weight: 600;
}

/* The target's keywords that answer this test: when each fires on the right, in the verdict's
   colours (--threat for a failure, --usable for a success). Only the style changes with the
   verdict, so nothing moves. */
.st-keywords {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-shadow: none;
}
.st-keyword {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 8px;
  padding: 5px 9px;
  border-radius: 6px;
  background: rgba(18, 22, 30, 0.86);
  border: 1px solid rgba(196, 169, 118, 0.28);
  border-left: 3px solid color-mix(in srgb, var(--usable) 35%, #777);
  color: #f2e8d2;
  font-size: 0.82rem;
  line-height: 1.4;
  word-break: keep-all;
  transition: opacity 0.3s, box-shadow 0.3s;
}
.st-keyword__name {
  color: var(--hovered);
  white-space: nowrap;
}
.st-keyword__when {
  font-size: 0.72rem;
  font-weight: 700;
  border-radius: 3px;
  padding: 1px 6px;
  white-space: nowrap;
  background: rgba(255, 255, 255, 0.14);
}
.st-keyword--fail { border-left-color: var(--threat); }
.st-keyword--fail .st-keyword__when { background: var(--threat); color: #fff0ec; }
.st-keyword--fail.st-keyword--fired {
  background: linear-gradient(90deg, color-mix(in oklch, var(--threat) 38%, transparent), rgba(18, 22, 30, 0.86) 70%);
  box-shadow: 0 0 12px color-mix(in oklch, var(--threat) 55%, transparent);
}
.st-keyword--pass { border-left-color: var(--usable); }
/* A damage row's source chip gives way first: a long card name ends in "…", its effect stays whole. */
.st-keyword--pass {
  grid-template-columns: minmax(0, max-content) 1fr auto;
}
.st-keyword--pass .st-keyword__text {
  min-width: max-content;
}
.st-keyword .seal-ref {
  display: flex;
  align-items: center;
  min-width: 0;
}
.st-keyword .seal-ref__seal {
  flex: none;
}
.st-keyword .seal-ref__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.st-keyword--pass .st-keyword__when { background: var(--usable); color: #2a1f0c; }
.st-keyword--pass.st-keyword--fired {
  background: linear-gradient(90deg, color-mix(in oklch, var(--usable) 26%, transparent), rgba(18, 22, 30, 0.86) 70%);
  box-shadow: 0 0 12px color-mix(in oklch, var(--usable) 45%, transparent);
}
.st-keyword--spared { opacity: 0.45; }
.st-keyword--off { opacity: 0.5; border-left-color: #555; }
.st-keyword--off .st-keyword__name { text-decoration: line-through; color: #bbb; }
.st-keyword__why { font-size: 0.75rem; color: #c9c9c9; grid-column: 2 / 4; }
/* One line on every screen: the text is written short, and a narrow screen cuts its end. */
.st-keyword__text,
.st-keyword__why {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The magnifier on a small card a finger presses for its card view: a corner badge, not a label,
   where the card is a thumbnail (the cause, the heading's target on a phone). */
.st-card-zoom {
  position: absolute;
  right: 2px;
  bottom: 2px;
  margin: 0;
  min-height: 22px;
  padding: 2px 5px;
  font-size: 0.7rem;
  z-index: 3;
}
.st-cause-slot--sheet {
  cursor: pointer;
}

.st-cause-slot {
  position: relative;
  display: block;
  width: 48px;
  height: 62px;
  border-radius: 5px;
  overflow: hidden;
  flex: none;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
}

.st-cause-slot--sideways {
  width: 62px;
  height: 44px;
}

.st-cause-slot--sideways img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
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

.st-card-pane {
  position: relative;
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

.st-investigator-portrait {
  width: 38px;
  height: 38px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid color-mix(in srgb, var(--fs-accent) 55%, transparent);
}

/* The chips beside the title, the switcher and ST: small dark pills on the scene. */
.st-switch-btn,
.st-tool-chip,
.st-icon-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--fs-accent) 40%, transparent);
  background: rgba(10, 12, 18, 0.72);
  color: var(--gothic-gold-bright);
  font-size: 0.74rem;
  font-weight: 700;
  white-space: nowrap;
  text-shadow: none;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.st-switch-btn:hover,
.st-tool-chip:hover,
.st-icon-btn:hover {
  border-color: var(--fs-accent);
}

.st-switch-btn {
  padding-left: 3px;
}

.st-switch-btn--active {
  border-color: var(--usable);
  box-shadow: 0 0 8px color-mix(in oklch, var(--usable) 40%, transparent);
}

.st-switch-btn__img {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
}

.st-tool-chip--open {
  border-color: var(--fs-accent);
  background: color-mix(in srgb, var(--fs-accent) 18%, rgba(10, 12, 18, 0.8));
}

.st-icon-btn {
  justify-content: center;
  width: 28px;
  padding: 0;
  font-size: 0.68rem;
  font-weight: 800;
}

.st-steps-bar {
  display: flex;
  justify-content: center;
  gap: 4px;
  font-size: 0.68rem;
  font-weight: 700;
  color: color-mix(in srgb, var(--gothic-gold-bright) 45%, transparent);
}

.st-steps-bar .active {
  color: #120e08;
  background: var(--fs-accent);
  padding: 1px 6px;
  border-radius: 4px;
  text-shadow: none;
}

/* The tested skill, in its own colour lifted toward white so it reads on the dark stage:
   a large icon before the title, and the icon and name above the skill number. */
.st-title-glyph,
.st-skill-glyph,
.st-skill-name {
  color: color-mix(in oklch, var(--st-skill, var(--usable)) 62%, white);
}

.st-title-glyph {
  margin-right: 0.28em;
  font-size: 1.35em;
  vertical-align: -0.06em;
  text-shadow: 0 0 14px color-mix(in oklch, var(--st-skill, var(--usable)) 70%, transparent);
}

/* Slotted into the duel's labels. */
.st-skill-glyph {
  font-size: 1.9rem;
}

.st-skill-glyph {
  flex: none;
}

.st-skill-name {
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.st-diff-name {
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

/* What is left of the bag here: a RevealAndChoose tree (a question) and the debug draw.
   Its parts sit straight in the body's column, so an empty part leaves no gap. */
.st-chaos-center,
.st-chaos-center :deep(.chaos-bag) {
  display: contents;
}

.st-chaos-center :deep(.chaos-bag-contents:empty) {
  display: none;
}

.st-chaos-center :deep(.bag-toolbar) {
  margin: 0;
  border-radius: 6px;
  background: rgba(10, 12, 18, 0.72);
}

.st-focused-tokens {
  display: flex;
  justify-content: center;
  gap: 8px;
  padding: 0 14px;
}

.st-token-effects {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.78rem;
  text-align: left;
  text-shadow: none;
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
  border-color: color-mix(in oklch, var(--usable) 85%, transparent);
  box-shadow: 0 0 10px color-mix(in oklch, var(--usable) 28%, transparent);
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

.st-half-resources {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-weight: 800;
}

.st-half-resources img {
  width: 22px;
}

/* The verdict, once the playback has shown it: one large word in the stage's tone. */
.st-result-stamp {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin: 0 auto;
}

.st-result-stamp--success {
  color: var(--usable);
  animation: st-verdict-rise 450ms ease-out;
}

.st-result-stamp--failure {
  color: color-mix(in srgb, var(--threat) 60%, var(--hovered));
  animation: st-verdict-fall 400ms ease-out;
}

.st-result-stamp__word {
  font-family: "GyeonggiBatang", Georgia, serif;
  font-size: 2.6rem;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 0.18em;
  text-shadow:
    0 0 18px color-mix(in oklch, currentColor 55%, transparent),
    0 2px 8px rgba(0, 0, 0, 0.9);
}

.st-result-stamp__margin {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--gothic-gold-bright);
  opacity: 0.8;
}

@keyframes st-verdict-rise {
  from { opacity: 0; transform: translateY(8px) scale(.88); }
  to { opacity: 1; transform: none; }
}
@keyframes st-verdict-fall {
  from { opacity: 0; transform: translateY(-10px); }
  54% { opacity: 1; transform: translateY(2px); }
  to { transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .st-result-stamp { animation: none; }
}

.st-tools-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px;
}
.st-foot-tools {
  flex-basis: 100%;
  min-height: 30px;
}
.st-foot-tools:empty {
  display: none;
}

.st-committed-box {
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(10, 12, 18, 0.55);
  border: 1px solid color-mix(in srgb, var(--gothic-gold-bright) 22%, transparent);
  text-shadow: none;
}

/* A grid of card faces, as every card choice is (mulligan, search). Room above a card for its committer. */
.st-commit-hand-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  align-items: end;
  gap: 18px 8px;
}
/* Room above a card for its committer's portrait: only when there are cards. Modifiers alone
   sit on the box's middle, with room under them for their value. */
.st-commit-hand-list:has(.st-commit-slot) {
  padding-top: 18px;
}
.st-commit-hand-list:not(:has(.st-commit-slot)) {
  padding-bottom: 6px;
}

/* Committed: lit and checked, in its place. Nothing moves or grows when a card goes in or
   comes out (no raise, no slide): only its mark changes. In the hand: at full light, so it
   reads as playable (the border and the + say a click commits it). */
.st-commit-slot {
  position: relative;
  min-width: 0;
  transition: transform 0.12s ease;
}

/* A committed card stands a little out of the row. A transform: its place in the grid, and
   every other card's, stays (AGENTS.md, Screen rules: no shift). */
.st-commit-slot--in {
  transform: translateY(-8px);
  filter: drop-shadow(0 0 10px color-mix(in oklch, var(--usable) 45%, transparent));
}

@media (prefers-reduced-motion: reduce) {
  .st-commit-slot {
    transition: none;
  }
}

.st-commit-slot :deep(.hybrid-card:hover) {
  transform: none;
}


/* The modifiers: round chips of their cards' art, a centred row of their own above the cards,
   parted from them by a solid rule. */
.st-source-mods {
  grid-column: 1 / -1;
  display: flex;
  justify-content: center;
  gap: 8px;
}
.st-source-mods:not(:last-child) {
  padding-bottom: 14px;
  border-bottom: 1px solid color-mix(in srgb, var(--gothic-gold-bright) 30%, transparent);
}

.st-source-mod {
  position: relative;
  width: 58px;
  height: 58px;
  border-radius: 50%;
}

/* The art only: the card fills the circle's width, zoomed in on where its art sits. */
.st-source-mod__frame {
  display: block;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--usable) 70%, transparent);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
}

.st-source-mod__art {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
  transform: scale(1.35);
}

.st-source-mod.st-duel-armed,
.st-source-mod.st-duel-lit {
  border-radius: 50%;
}

/* What the modifier adds, in the skill's colour; a penalty in the threat colour. */
.st-source-mod__value {
  position: absolute;
  bottom: -6px;
  right: -8px;
  min-width: 28px;
  height: 22px;
  padding: 0 6px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--usable);
  color: #1d1608;
  font: 400 0.9rem/1 Arkham, Georgia, serif;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.7);
  pointer-events: none;
}

.st-source-mod__value--neg {
  background: var(--threat);
  color: #fff;
}


.st-commit-slot__by {
  position: absolute;
  top: -16px;
  left: 50%;
  width: 32px;
  height: 32px;
  margin-left: -16px;
  z-index: 1;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
  border: 2px solid var(--usable);
  box-shadow: 0 0 0 2px rgba(10, 12, 18, 0.9), 0 2px 8px rgba(0, 0, 0, 0.8);
  pointer-events: none;
}

.st-commit-slot :deep(.hybrid-card--selected) {
  outline-color: var(--usable);
}

.st-commit-slot :deep(.hybrid-card__check) {
  width: 22px;
  height: 22px;
  background: var(--usable);
  color: #1d1608;
}

/* What a click would do, in the check's corner on hover: + in, − back out. */
.st-commit-slot__mark {
  position: absolute;
  top: 5px;
  right: 5px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--usable);
  color: #1d1608;
  font: 400 1rem/1 Arkham, Georgia, serif;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.7);
  opacity: 0;
  transition: opacity 0.14s ease;
  pointer-events: none;
}

:where(html:not(.finger-input)) .st-commit-slot:hover .st-commit-slot__mark {
  opacity: 1;
}

.st-commit-slot--removable .st-commit-slot__mark {
  background: var(--threat);
  color: #fff;
}

:where(html:not(.finger-input)) .st-commit-slot--removable:hover :deep(.hybrid-card__check) {
  opacity: 0;
}

:where(html:not(.finger-input)) .st-commit-slot--removable :deep(.hybrid-card:hover) {
  border-color: var(--threat);
  outline-color: var(--threat);
  box-shadow: 0 4px 14px color-mix(in oklch, var(--threat) 30%, transparent);
}

/* Another seat's, or the window is over: nothing to click. */
.st-commit-slot--fixed :deep(.hybrid-card) {
  cursor: default;
  transform: none;
  box-shadow: none;
  border-color: rgba(196, 169, 118, 0.35);
}

/* Small (committedSmall): one line of thumbnails, whose cards they are still told. */
.st-committed-box--small {
  padding: 6px 10px;
}
.st-committed-box--small .st-commit-hand-list,
.st-committed-box--small .st-commit-hand-list:has(.st-commit-slot) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 0;
}
.st-committed-box--small .st-source-mods {
  flex-wrap: wrap;
  gap: 6px;
  padding: 0;
  border: 0;
}
.st-committed-box--small .st-source-mod {
  width: 36px;
  height: 36px;
  margin-bottom: 8px;
}
.st-committed-box--small .st-source-mod__value {
  right: 50%;
  bottom: -9px;
  translate: 50% 0;
  height: 17px;
  font-size: 0.72rem;
}
.st-committed-box--small .st-commit-slot {
  width: 40px;
  transform: none;
}
.st-committed-box--small .st-commit-slot__by {
  top: -4px;
  left: -4px;
  width: 20px;
  height: 20px;
  margin: 0;
  border-width: 1px;
}
.st-committed-box--small :deep(.hybrid-card) {
  border-radius: 5px;
}
.st-committed-box--small :deep(.hybrid-card__ribbon) {
  display: none;
}
.st-committed-box--small :deep(.hybrid-card__check) {
  top: 3px;
  right: 3px;
  width: 15px;
  height: 15px;
  font-size: 0.6rem;
}

/* The chips that are not sources: big enough to read, each on a quiet plate, without the
   shared chip's drop shadows (they blur small glyphs on the dark stage). A skill glyph
   takes its skill's colour lifted toward white, as the labels above the numbers do. */
.st-modifiers-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  padding: 0 14px;
}

.st-modifier-pill {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid color-mix(in srgb, var(--usable) 22%, transparent);
  font-size: 1.05rem;
  text-shadow: none;
}

/* The rail chip is set at 11px for a card's corner; here it takes the plate's size. */
.st-modifier-pill :deep(.modifier-chip--rail) {
  font-size: inherit;
  gap: 0.35em;
}

.st-modifier-pill :deep(.modifier-chip__glyphs) {
  width: 1.3em;
  font-size: 1.3em;
}

.st-modifier-pill :deep(.modifier-glyph),
.st-modifier-pill :deep(.modifier-chip__qualifier) {
  filter: none;
}

.st-modifier-pill :deep(.modifier-chip__numeral) {
  text-shadow: none;
}

.st-modifier-pill :deep(.willpower-icon.modifier-glyph) { color: color-mix(in oklch, var(--willpower) 62%, white) !important; }
.st-modifier-pill :deep(.intellect-icon.modifier-glyph) { color: color-mix(in oklch, var(--intellect) 62%, white) !important; }
.st-modifier-pill :deep(.combat-icon.modifier-glyph) { color: color-mix(in oklch, var(--combat) 62%, white) !important; }
.st-modifier-pill :deep(.agility-icon.modifier-glyph) { color: color-mix(in oklch, var(--agility) 62%, white) !important; }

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
  /* One height for the draw, the continue and a skip alone, so the foot does not hop. */
  min-height: 46px;
}

.st-canceled-tokens {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 0.72rem;
  font-weight: 700;
  color: color-mix(in srgb, var(--gothic-gold-bright) 75%, transparent);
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
  border: 1px solid color-mix(in oklch, var(--usable) 65%, transparent);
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
  background: color-mix(in oklch, var(--usable) 20%, transparent);
  border: 1px solid color-mix(in oklch, var(--usable) 55%, transparent);
  color: #fff3c4;
  font-size: 0.7rem;
}

.st-reaction-list {
  display: grid;
  /* auto-fit: a lone row takes the box's width, not one 240px column beside empty ones (its
     name was cut once the row read 동사 · 대상). */
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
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
  border-color: color-mix(in oklch, var(--usable) 82%, transparent);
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

@media (max-width: 1400px) {
  .st-card-pane {
    flex: 0 0 150px;
  }
  .st-target-card :deep(.card) {
    width: 150px !important;
  }
}

/* Phone (--layout-compact-max): the stage fills the screen under the game bar and the
   column takes all of it, so the body scrolls between the heading and the buttons. The
   target card is a thumbnail at the heading's start, one line with the title (a tap opens
   the card view); the source card is the cause row's. Three classes to outrank
   FocusStage's scoped rules. */
@media (max-width: 1100px) {
  :global(.fs.skill-test-focus-wrapper.fs--scene) {
    padding: 86px 8px 8px;
  }
  :global(.fs.skill-test-focus-wrapper .fs-stage) {
    position: relative;
    width: 100%;
    height: 100%;
    /* As wide as the column, centred: a fold opened sideways (1000px) had it at the left. */
    max-width: var(--fs-column-max);
    /* Its own layout (the target card pinned in the heading), not the card-beside-column one. */
    flex-direction: column;
    margin-inline: auto;
    align-items: stretch;
    gap: 0;
  }
  :global(.fs.skill-test-focus-wrapper .fs-card) {
    position: absolute;
    left: 0;
    top: 2px;
    z-index: 2;
  }
  :global(.fs.skill-test-focus-wrapper .fs-card::before) {
    display: none;
  }
  :global(.fs.skill-test-focus-wrapper .fs-column) {
    width: auto;
    height: auto;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    max-height: none;
  }
  :global(.fs.skill-test-focus-wrapper .fs-titles) {
    min-width: 140px;
  }
  /* Mockup D on a phone: the card the test is against stands at the head's start (a press
     opens its card view), the card used for it over its corner; the title and the cause
     sentence beside them. */
  .st-card-pane {
    flex: none;
    cursor: pointer;
  }
  .st-target-card :deep(.card),
  .st-target-card--concealed {
    width: 64px !important;
    border-radius: 5px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
  }
  .st-target-card--swarm > img.card {
    display: none;
  }
  .st-source-subcard {
    position: absolute;
    right: -10px;
    bottom: -8px;
    width: 34px;
  }
  .st-source-subcard :deep(.card) {
    width: 34px !important;
    border-radius: 3px;
  }
  :global(.fs.skill-test-focus-wrapper:has(.st-card-pane) .fs-heading) {
    padding-left: 84px;
    min-height: 96px;
  }
  :global(.fs.skill-test-focus-wrapper .fs-title) {
    font-size: 1.35rem;
    line-height: 1.2;
  }
  /* A phone's grid: smaller faces, the name ribbon goes, a tap opens the card view. */
  .st-commit-hand-list {
    grid-template-columns: repeat(auto-fill, minmax(62px, 1fr));
  }
  .st-commit-slot :deep(.hybrid-card__ribbon),
  .st-commit-slot :deep(.hybrid-card__text) {
    display: none;
  }
  /* Every row on the column's centre line, as the dial row is: on a fold the column is
     640px and its heading, commit row and button at the left made it read off-centre. */
  :global(.fs.skill-test-focus-wrapper .fs-actions) {
    justify-content: center;
  }
  .st-cause {
    justify-content: center;
  }
}
</style>
