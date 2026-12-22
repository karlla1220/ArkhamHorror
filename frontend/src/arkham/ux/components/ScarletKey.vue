<script lang="ts" setup>
import { computed } from 'vue'
import { Game } from '@/arkham/types/Game'
import * as ArkhamGame from '@/arkham/types/Game'
import { AbilityLabel, AbilityMessage, Message, MessageType } from '@/arkham/types/Message'
import { cardImage } from '@/arkham/cardImages'
import { useCardView, useOpenChoices } from '@/arkham/composables/useCardView'
import { useFinePointer } from '@/arkham/composables/useLayout'
import AttachmentName from '@/arkham/ux/components/AttachmentName.vue'
import * as Arkham from '@/arkham/types/ScarletKey'
import TokenPool from '@/arkham/ux/components/TokenPool.vue';

export interface Props {
  game: Game
  scarletKey: Arkham.ScarletKey
  playerId: string
  atLocation?: boolean
  attached?: boolean
}

const props = withDefaults(defineProps<Props>(), { atLocation: false, attached: false })
const emit = defineEmits<{
  choose: [value: number]
}>()

const code = computed(() => Arkham.scarletKeyFace(props.scarletKey))
const image = computed(() => cardImage(code.value))

const id = computed(() => props.scarletKey.id)

const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))
const choose = (idx: number) => emit('choose', idx)

function canInteract(c: Message): boolean {
  if (c.tag === MessageType.TARGET_LABEL && c.target.contents === id.value) {
    return true
  }
  return false
}

const cardAction = computed(() => choices.value.findIndex(canInteract))

const crossedOff = computed(() => {
  const entries = props.scarletKey.meta?.crossedOff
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
  } else if (source.tag === 'ScarletKeySource') {
    return source.contents === id.value
  }

  return false
}

// Its abilities are rows of its choices (useOpenChoices), not buttons under it.
const openChoices = useOpenChoices(() => props.game, () => props.playerId)
// A finger has no hover overlay to read a card by: a tap that answers nothing opens its card view.
const cardView = useCardView()
const finePointer = useFinePointer()
function press() {
  if (openChoices(id.value, code.value, abilities.value.length > 0, cardAction.value)) return
  if (cardAction.value !== -1) choose(cardAction.value)
  else if (!finePointer.value) cardView.open({ entityId: id.value, code: code.value })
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

</script>

<template>
  <div class="scarletKey" :class="{ attached, attachment: attached }">
    <div class="scarletKey-card">
      <!-- .self: a press on the margin round an attached strip, which a finger gets (AttachmentName.vue) -->
      <div class="image-container" :class="{ 'attachment-face': attached }" @click.self="attached && press()">
        <img :src="image"
          :data-id="scarletKey.id"
          :class="{ 'scarletKey--can-interact': cardAction !== -1, 'attachment-strip': attached }"
          :data-crossed-off="crossedOff"
          class="card scarletKey"
          @click="press"
        />
        <AttachmentName v-if="attached" :card-code="code" />
        <div class="pool" :class="{ 'attachment-pool': attached }">
          <TokenPool :tokens="scarletKey.tokens" :target="{ tag: 'ScarletKeyTarget', contents: scarletKey.id }" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scarletKey--can-interact {
  border: 3px solid var(--select);
  box-shadow: var(--select-glow);
  border-radius: 15px;
  cursor: pointer;
}

.scarletKey {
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

.scarletKey-card {
  display: flex;
  flex-direction: column;
}

.attached .scarletKey-card {
  width: 100%;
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
}

.pool {
  position: absolute;
  top: 10%;
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  align-self: flex-start;
  align-items: flex-end;
  z-index: var(--z-index-15);
  :deep(img) {
    width: var(--card-token-width);
    height: auto;
  }

  :deep(.token-container) {
    width: var(--card-token-width);
  }

  &:not(:has(.key--can-interact)) {
    pointer-events: none;
  }
}
</style>
