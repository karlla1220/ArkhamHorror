<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dropdown } from 'floating-vue'
import Asset from '@/arkham/components/Asset.vue'
import CardView from '@/arkham/components/Card.vue'
import Event from '@/arkham/components/Event.vue'
import Investigator from '@/arkham/components/Investigator.vue'
import KeyToken from '@/arkham/components/Key.vue'
import ScarletKey from '@/arkham/components/ScarletKey.vue'
import Story from '@/arkham/components/Story.vue'
import Treachery from '@/arkham/components/Treachery.vue'
import { type HangGroup, hangCount, hangEntityIds, revealFacedownCard } from '@/arkham/agendaActHangers'
import { cardImage } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useDebug } from '@/arkham/debug'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { type Card, toCardContents } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import * as ArkhamGame from '@/arkham/types/Game'
import { keysMatch, keyToId } from '@/arkham/types/Key'
import { MessageType } from '@/arkham/types/Message'
import type { InterpretedChoice } from '@/arkham/interpreter/types'
import { useDbCardStore } from '@/stores/dbCards'

/* The cards hanging under an agenda or act banner, like a location's attachments: one name strip
 * per group (a few of the same card share one), up to three, the rest folded into "+N". A strip
 * only says the thing is there; clicking it opens the real cards (Treachery, Story, Asset …) in a
 * popover, where their abilities, debug windows and drags work as they do anywhere else. A strip
 * rings (`--can-interact`) while a question names something in it, and its popover opens by itself
 * when everything the seat can do is in there. */
const props = defineProps<{
  game: Game
  playerId: string
  groups: HangGroup[]
}>()

const emit = defineEmits<{ choose: [index: number] }>()

const { t } = useI18n()
const debug = useDebug()
const dbCards = useDbCardStore()
const actionHub = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()
const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))

const MAX_STRIPS = 3
const shown = computed(() => (props.groups.length > MAX_STRIPS ? props.groups.slice(0, MAX_STRIPS - 1) : props.groups))
const folded = computed(() => (props.groups.length > MAX_STRIPS ? props.groups.slice(MAX_STRIPS - 1) : []))

function relationLabel(group: HangGroup): string {
  switch (group.relation) {
    case 'attached': return t('hud.scenarioBar.relAttached')
    case 'next': return t('hud.scenarioBar.relNext')
    case 'under': return t('hud.scenarioBar.relUnder')
    default: {
      const never: never = group.relation
      return never
    }
  }
}

function label(group: HangGroup): string {
  if (group.kind === 'key') return t('hud.scenarioBar.keysCount', { count: group.keys.length })
  if (group.kind === 'cards' && group.relation === 'under') return t('hud.scenarioBar.underCount', { count: group.cards.length })
  if (group.kind === 'scarletKey') return t('hud.scenarioBar.keysCount', { count: group.ids.length })
  return lookupCardName(dbCards, group.cardCode, group.cardCode ?? '')
}

function art(group: HangGroup): string | null {
  if (group.kind === 'cards' && (group.hidden || group.relation === 'under')) return null
  return group.cardCode ? cardImage(group.cardCode) : null
}

/* Whether a choice is about something in this group, read from the action hub: its highlight ids
 * carry the entity ids and the card ids (a card lying in a pile is asked about by card id). A key
 * has no entity ref, so a KeyLabel is matched on the key itself, as Key.vue does. */
function choiceInGroup(c: InterpretedChoice, group: HangGroup): boolean {
  if (group.kind === 'key') {
    const message = c.message
    return message.tag === MessageType.KEY_LABEL && group.keys.some((k) => keysMatch(message.key, k))
  }
  const ids = hangEntityIds(group)
  return c.highlightIds.some((id) => ids.includes(id))
}

const hubChoices = computed(() => actionHub.hub.value.allChoices)

/* The ids the board highlight may name for a group: its entities and their cards, so a strip
 * rings the way the Treachery / Story it stands for would while a playback or a hover points at it. */
function ringIds(group: HangGroup): string[] {
  const ids = hangEntityIds(group)
  const cardIdOf = (id: string): string | undefined => {
    switch (group.kind) {
      case 'treachery': return props.game.treacheries[id]?.cardId
      case 'event': return props.game.events[id]?.cardId
      case 'story': return props.game.stories[id]?.cardId
      case 'asset': return props.game.assets[id]?.cardId
      case 'investigator':
      case 'scarletKey':
      case 'cards':
      case 'key':
        return undefined
      default: {
        const never: never = group
        return never
      }
    }
  }
  return [...ids, ...ids.map(cardIdOf).filter((id): id is string => Boolean(id))]
}

function groupHasChoice(group: HangGroup): boolean {
  return hubChoices.value.some((c) => choiceInGroup(c, group))
}

const open = ref<Record<string, boolean>>({})

// Read-only rows of a question (flavour, a greyed-out option, a tooltip) are not things to do.
const INERT = new Set<string>([MessageType.INFO, MessageType.INVALID_LABEL, MessageType.TOOLTIP_LABEL])

/* Every choice the seat has left is on something in these groups: open them, since the board shows
 * nothing else to click (a forced story ability next to the act is the case that matters). */
function onlyChoicesIn(groups: HangGroup[]): boolean {
  const actionable = hubChoices.value.filter((c) => !INERT.has(c.message.tag))
  return actionable.length > 0 && actionable.every((c) => groups.some((g) => choiceInGroup(c, g)))
}

function autoOpen() {
  for (const g of shown.value) if (groupHasChoice(g) && onlyChoicesIn([g])) open.value[g.key] = true
  if (folded.value.some(groupHasChoice) && onlyChoicesIn(folded.value)) open.value.__more = true
}
onMounted(() => nextTick(autoOpen))
watch(hubChoices, () => nextTick(autoOpen))

function choose(index: number) {
  open.value = {}
  emit('choose', index)
}

function visibleCards(cards: Card[]): Card[] {
  return debug.active ? cards.map(revealFacedownCard) : cards
}
</script>

<template>
  <div v-if="groups.length > 0" class="banner-hangers">
    <Dropdown
      v-for="group in shown"
      :key="group.key"
      v-model:shown="open[group.key]"
      placement="bottom"
      :distance="6"
      :triggers="['click']"
      :auto-hide="true"
      :disabled="group.kind === 'cards' && group.hidden"
      theme="cards-under-popover"
    >
      <button
        type="button"
        class="banner-hanger"
        :class="{
          'banner-hanger--can-interact': groupHasChoice(group),
          'banner-hanger--hidden': group.kind === 'cards' && group.hidden,
          'banner-hanger--highlighted': highlight.isHighlighted(...ringIds(group)) && !highlight.isPlayingThreat(...ringIds(group)),
          'banner-hanger--playing-threat': highlight.isPlayingThreat(...ringIds(group)),
          'playback-anchor': highlight.isPlayingPrimary(...ringIds(group)),
        }"
        :style="art(group) ? { backgroundImage: `url(${art(group)})` } : undefined"
        :data-image-id="group.cardCode ?? undefined"
      >
        <small class="banner-hanger__rel">{{ relationLabel(group) }}</small>
        <span class="banner-hanger__name">{{ label(group) }}</span>
        <em v-if="hangCount(group) > 1 && group.kind !== 'cards' && group.kind !== 'key'" class="banner-hanger__count">×{{ hangCount(group) }}</em>
      </button>
      <template #popper>
        <div class="banner-hanger-popover">
          <template v-if="group.kind === 'treachery'">
            <Treachery v-for="id in group.ids" :key="id" :treachery="game.treacheries[id]" :game="game" :playerId="playerId" @choose="choose" />
          </template>
          <template v-else-if="group.kind === 'event'">
            <Event v-for="id in group.ids" :key="id" :event="game.events[id]" :game="game" :playerId="playerId" @choose="choose" />
          </template>
          <template v-else-if="group.kind === 'story'">
            <Story v-for="id in group.ids" :key="id" :story="game.stories[id]" :game="game" :playerId="playerId" @choose="choose" />
          </template>
          <template v-else-if="group.kind === 'asset'">
            <Asset v-for="id in group.ids" :key="id" :asset="game.assets[id]" :game="game" :playerId="playerId" @choose="choose" />
          </template>
          <template v-else-if="group.kind === 'scarletKey'">
            <ScarletKey v-for="id in group.ids" :key="id" :scarletKey="game.scarletKeys[id]" :game="game" :playerId="playerId" @choose="choose" />
          </template>
          <template v-else-if="group.kind === 'key'">
            <KeyToken v-for="k in group.keys" :key="keyToId(k)" :keyToken="k" :game="game" :playerId="playerId" @choose="choose" />
          </template>
          <template v-else-if="group.kind === 'investigator'">
            <Investigator
              v-for="id in group.ids"
              :key="id"
              :game="game"
              :choices="choices"
              :playerId="playerId"
              :portrait="true"
              :investigator="game.investigators[id]"
              @choose="choose"
            />
          </template>
          <template v-else-if="group.kind === 'cards'">
            <CardView v-for="card in visibleCards(group.cards)" :key="toCardContents(card).id" :game="game" :playerId="playerId" :card="card" @choose="choose" />
          </template>
        </div>
      </template>
    </Dropdown>

    <Dropdown
      v-if="folded.length > 0"
      v-model:shown="open.__more"
      placement="bottom"
      :distance="6"
      :triggers="['click']"
      :auto-hide="true"
      theme="cards-under-popover"
    >
      <button
        type="button"
        class="banner-hanger banner-hanger--more"
        :class="{ 'banner-hanger--can-interact': folded.some(groupHasChoice) }"
      >
        <span class="banner-hanger__name">{{ t('hud.scenarioBar.moreHangers', { count: folded.length }) }}</span>
      </button>
      <template #popper>
        <div class="banner-hanger-popover banner-hanger-popover--list">
          <BannerHangers :game="game" :playerId="playerId" :groups="folded" @choose="choose" />
        </div>
      </template>
    </Dropdown>
  </div>
</template>

<style scoped>
.banner-hangers {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: -3px 10px 0;
}

.banner-hangers :deep(.v-popper) {
  display: block;
}

/* A name strip hanging from the banner, the card's art faint behind its name. */
.banner-hanger {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: 22px;
  padding: 0 8px;
  border: 0;
  border-radius: 0 0 4px 4px;
  overflow: hidden;
  background-color: #151b26;
  background-repeat: no-repeat;
  background-size: 160% auto;
  background-position: 50% 18%;
  color: #efe3c8;
  text-align: left;
  cursor: pointer;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px color-mix(in oklch, var(--usable) 35%, transparent),
    0 3px 5px rgba(0, 0, 0, 0.45);
}

.banner-hanger::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(8, 10, 16, 0.88) 0%, rgba(8, 10, 16, 0.65) 55%, rgba(8, 10, 16, 0.3) 100%);
}

.banner-hangers > :nth-child(2) .banner-hanger {
  width: calc(100% - 8px);
  margin-left: 4px;
}

.banner-hangers > :nth-child(3) .banner-hanger {
  width: calc(100% - 16px);
  margin-left: 8px;
}

.banner-hanger--can-interact {
  z-index: 1;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px var(--usable),
    var(--usable-glow);
}

.banner-hanger--highlighted {
  z-index: 1;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px var(--hovered),
    var(--hovered-glow);
}

.banner-hanger--playing-threat {
  z-index: 1;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px var(--threat),
    var(--threat-glow);
}

.banner-hanger--hidden {
  cursor: default;
  opacity: 0.7;
}

.banner-hanger--more {
  justify-content: center;
}

.banner-hanger__rel {
  position: relative;
  flex: none;
  margin-right: 5px;
  font-size: 0.6rem;
  color: #9aa3b5;
}

.banner-hanger__name {
  position: relative;
  min-width: 0;
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-shadow: 0 1px 2px #000;
}

.banner-hanger__count {
  position: relative;
  flex: none;
  margin-left: auto;
  padding-left: 6px;
  font-style: normal;
  font-size: 0.64rem;
  font-weight: 800;
  color: var(--usable);
}

.banner-hanger-popover {
  --card-width: 100px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-width: min(720px, 90vw);
  padding: 8px;
}

.banner-hanger-popover--list {
  display: block;
  width: 260px;
}
</style>
