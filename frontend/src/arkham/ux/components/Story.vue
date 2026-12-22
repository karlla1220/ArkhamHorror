<script lang="ts" setup>
import { useCardView, useOpenChoices } from '@/arkham/composables/useCardView'
import { computed, ref } from 'vue'
import { useFinePointer } from '@/arkham/composables/useLayout'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useDebug } from '@/arkham/debug'
import CardDebugWindow from '@/arkham/components/debug/CardDebugWindow.vue'
import { Game } from '@/arkham/types/Game'
import * as ArkhamGame from '@/arkham/types/Game'
import { AbilityLabel, AbilityMessage, Message, MessageType } from '@/arkham/types/Message'
import { cardImage } from '@/arkham/cardImages'
import { useCardFlip } from '@/arkham/composables/useCardFlip'
import AttachmentName from '@/arkham/ux/components/AttachmentName.vue'
import Token from '@/arkham/ux/components/Token.vue'
import { readTokenBag } from '@/arkham/types/TokenBag'
import * as Arkham from '@/arkham/types/Story'
import TokenPool from '@/arkham/ux/components/TokenPool.vue';
import { TokenType } from '@/arkham/types/Token';

export interface Props {
  game: Game
  story: Arkham.Story
  playerId: string
  atLocation?: boolean
  attached?: boolean
}

const props = withDefaults(defineProps<Props>(), { atLocation: false, attached: false })
const emit = defineEmits<{
  choose: [value: number]
}>()

const code = computed(() => (props.story.flipped ? props.story.flippedArt : props.story.art))
const image = computed(() => cardImage(code.value))

const { displayedImage, flipping } = useCardFlip(image)

const id = computed(() => props.story.id)
// A finger has no hover overlay to read a card by: a tap that answers nothing opens its card
// view (its text and this seat's choices on it), as a place's tap does (Location.vue).
const finePointer = useFinePointer()
const { choicesForEntity } = useActionHub(() => props.game, () => props.playerId)
// The board's one card view (CardViewHost) shows this card when asked.
const cardView = useCardView()
const openView = () => cardView.open({ entityId: id.value, code: code.value })
// Its abilities are rows of its choices (useOpenChoices), not buttons under it.
const openChoices = useOpenChoices(() => props.game, () => props.playerId)
function onCardClick() {
  if (openChoices(id.value, code.value, abilities.value.length > 0, cardAction.value)) return
  if (directAction.value !== -1) emit('choose', directAction.value)
  else if (!finePointer.value) openView()
}
const debug = useDebug()
const debugging = ref(false)

const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))
const choose = (idx: number) => emit('choose', idx)

const checkmarks = computed(() => {
  return props.story.modifiers?.flatMap((m) => {
    if (m.type.tag !== 'UIModifier') return []
    const contents = m.type.contents
    if (typeof contents !== 'object' || contents.tag !== 'OverlayCheckmark') return []
    return [contents]
  }) ?? []
})


const bag = computed(() => readTokenBag(props.story.meta))
const setAsideTokens = computed(() => bag.value?.setAside ?? [])

function canInteract(c: Message): boolean {
  if (c.tag === MessageType.TARGET_LABEL && c.target.contents === id.value) {
    return true
  }
  return false
}

const cardAction = computed(() => choices.value.findIndex(canInteract))

const crossedOff = computed(() => {
  const entries = props.story.meta?.crossedOff
  if (!entries) return null
  return JSON.stringify(entries)
})

function isAbility(v: Message): v is AbilityLabel {
  if (v.tag !== MessageType.ABILITY_LABEL) {
    return false
  }

  const { source } = v.ability;

  if (source.sourceTag === 'ProxySource') {
    if ("contents" in source.source) {
      return source.source.contents === id.value
    }
  } else if (source.tag === 'StorySource') {
    return source.contents === id.value
  }

  return false
}

const abilities = computed(() => {
  return choices
    .value
    .reduce<AbilityMessage[]>((acc, v, i) => {
      if (isAbility(v)) {
        return [...acc, { contents: v, displayAsAction: false, index: i}];
      }

      return acc;
    }, []);
})

// Story cards generally expose a single story ability. Let the card itself
// select that unambiguous choice instead of requiring a second click on the
// ability button. Target-label choices still take precedence.
const directAction = computed(() => {
  if (cardAction.value !== -1) return cardAction.value
  return abilities.value.length === 1 ? abilities.value[0].index : -1
})

const civilians = computed(() => props.story.tokens[TokenType.Civilian])
const storyTokens = computed(() => {
  const { Civilian, ...rest } = props.story.tokens
  return rest
})

const hasPool = computed(() => Object.values(storyTokens.value).some((amount) => (amount ?? 0) > 0))
const sealedChaosTokens = computed(() => props.story.sealedChaosTokens ?? [])
</script>

<template>
  <div class="story" :class="{ attachment: attached }">
    <div class="story-card">
      <!-- .self: a press on the margin round an attached strip, which a finger gets (AttachmentName.vue) -->
      <div class="image-container" :class="{ 'attachment-face': attached }" @click.self="attached && onCardClick()">
        <img :src="displayedImage"
          :data-id="story.id"
          :class="{'story--can-interact': directAction !== -1, 'card--flipping': flipping, 'attachment-strip': attached }"
          :data-crossed-off="crossedOff"
          :data-checkmarks="JSON.stringify(checkmarks)"
          class="card story"
          @click="onCardClick"
        />
        <AttachmentName v-if="attached" :card-code="code" />
        <div class="pool" :class="{ 'attachment-pool': attached }" v-if="hasPool">
          <TokenPool :tokens="storyTokens" :target="{ tag: 'StoryTarget', contents: story.id }" />
        </div>
        <div class="sealed-tokens" v-if="sealedChaosTokens.length > 0">
          <Token v-for="(sealedToken, index) in sealedChaosTokens" :key="index" :token="sealedToken" :playerId="playerId" :game="game" @choose="choose" />
        </div>
        <TokenPool :tokens="{ Civilian: civilians }" :overrides="{ Civilian: { class: 'civilians' } }" />
      </div>
    </div>
    <div v-if="setAsideTokens.length > 0" class="infestation-tokens">
      <Token v-for="token in setAsideTokens" :key="token.id" :token="token" :playerId="playerId" :game="game" @choose="choose" />
    </div>
    <template v-if="debug.active">
      <button class="debug-open" @click="debugging = true">{{ $t('enemy.debug') }}</button>
    </template>
    <CardDebugWindow
      v-if="debugging"
      :game="game"
      :title="$t('debug.story.title')"
      :image="image"
      :sealedTokens="sealedChaosTokens"
      :target="{ tag: 'StoryTarget', contents: id }"
      @close="debugging = false"
    />
  </div>
</template>

<style scoped>
.story--can-interact {
  border: 3px solid var(--select);
  border-radius: 15px;
  cursor: pointer;
}

.story {
  display: flex;
  flex-direction: row;

  & :deep(.token) {
    width: 2em;
  }

  & :deep(.token-container) {
    width: fit-content;
  }
}

.infestation-tokens {
  width: fit-content;
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: 2em 2em;
  gap: 5px;
  padding: 5px;
  margin: 5px;
  background: rgba(255, 255, 255, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 5px;
  height: calc(4em + 10px);
}

.story-card {
  display: flex;
  flex-direction: column;
}

.attachment .story-card {
  width: 100%;
}

.attachment .image-container {
  place-content: stretch;
}

.button{
  margin-top: 2px;
  border: 0;
  color: #fff;
  border-radius: 4px;
  border: 1px solid var(--select);
}

.card {
  width: var(--card-width);
  max-width: var(--card-width);
  border-radius: 5px;
}

.image-container {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-areas: "base";
  place-items: center;
  place-content: center;

  > .pool {
    grid-area: base;
    pointer-events: none;
  }

  /* Sealed tokens sit on the card, like an asset's, but stay clickable so a
     "release the token sealed here" prompt can be answered from them. */
  > .sealed-tokens {
    grid-area: base;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 2px;
  }

  > .card {
    grid-area: base;
  }
}

.civilians {
  position: absolute;
  bottom: 0;
  right: 0;
  pointer-events: none;
  z-index: var(--z-index-10);
}
</style>
