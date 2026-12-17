<script lang="ts" setup>
/* What the investigator has besides the pools in the HUD's foot: keys, seals, other tokens,
 * injuries, and a ban on gaining resources or clues with what causes it. One line of chips in
 * the threat strip's form (a tiny picture and a name). Wider it stands under the foot; on a
 * phone it is the sheet's row under the card and its own strip under the row
 * (InvestigatorHudDock). Nothing here: no chip, and the strip goes. */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import CardSheet from '@/arkham/ux/components/CardSheet.vue'
import { keyToImage } from '@/arkham/ux/components/Key.vue'
import { sealToImage } from '@/arkham/ux/components/Seal.vue'
import { tokenConfig } from '@/arkham/ux/components/TokenPool.vue'
import { poolItemImage } from '@/arkham/ux/components/PoolItem.vue'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { clueProhibition, clueProhibitionTitle, isProhibited, prohibitionImageId } from '@/arkham/clueProhibitions'
import {
  isResourceProhibited,
  resourceProhibition,
  resourceProhibitionImage,
  resourceProhibitionTitle,
} from '@/arkham/resourceProhibitions'
import { cardImg } from '@/arkham/helpers'
import { thumbOf } from '@/arkham/cardImages'
import { logRefName } from '@/arkham/logRefName'
import type { Game } from '@/arkham/types/Game'
import type { Investigator } from '@/arkham/types/Investigator'
import { keysMatch, type ArkhamKey } from '@/arkham/types/Key'
import { MessageType } from '@/arkham/types/Message'
import type { Token } from '@/arkham/types/Token'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{ game: Game; playerId: string; investigator: Investigator }>()
const emit = defineEmits<{ choose: [index: number] }>()

const { t, te } = useI18n()
const dbCards = useDbCardStore()
const { hub } = useActionHub(() => props.game, () => props.playerId)

function keyName(k: ArkhamKey): string {
  const name = k.tag === 'TokenKey' ? k.contents.face : k.tag.replace(/Key$/, '')
  const key = `hud.investigatorHud.keys.${name}`
  return te(key) ? t(key) : name
}

// A key the question offers (KEY_LABEL): pressing its chip answers it, as the board's key does.
function keyChoice(k: ArkhamKey): number {
  const found = hub.value.allChoices.find(
    (c) => c.message.tag === MessageType.KEY_LABEL && keysMatch(c.message.key, k),
  )
  return found?.index ?? -1
}

const keys = computed(() =>
  (props.investigator.keys ?? []).map((k, i) => ({ key: `key-${i}`, image: keyToImage(k), label: keyName(k), choice: keyChoice(k) })),
)

const seals = computed(() =>
  (props.investigator.seals ?? []).map((s) => ({
    key: s.sealKind,
    image: sealToImage(s),
    label: t('hud.investigatorHud.seal', { kind: s.sealKind.replace(/^Seal/, '') }),
  })),
)

// The foot already counts these four.
const FOOT_TOKENS = new Set(['Resource', 'Clue', 'Damage', 'Horror'])
const tokens = computed(() =>
  (Object.entries(props.investigator.tokens ?? {}) as [Token, number | undefined][])
    .filter(([token, n]) => !FOOT_TOKENS.has(token) && (n ?? 0) > 0)
    .map(([token, n]) => {
      const config = tokenConfig(token)
      const named = `token.${token}`
      return {
        key: token,
        image: config.image ?? poolItemImage(config.type),
        label: `${te(named) ? t(named) : (config.tooltip ?? token)} ${n}`,
      }
    }),
)

const SUITS = [
  ['spadeInjury', '♠'],
  ['heartInjury', '♥'],
  ['diamondInjury', '♦'],
  ['clubInjury', '♣'],
] as const
const injuries = computed(() =>
  SUITS.filter(([tag]) =>
    (props.investigator.modifiers ?? []).some((m) => m.type.tag === 'ScenarioModifier' && m.type.contents === tag),
  ).map(([tag, suit]) => ({ key: tag, suit })),
)

type Ban = { key: string; label: string; title: string; art?: string; source?: string }
const bans = computed<Ban[]>(() => {
  const out: Ban[] = []
  const res = resourceProhibition(props.investigator)
  if (isResourceProhibited(res)) {
    out.push({
      key: 'resource',
      label: t('hud.investigatorHud.noResources'),
      title: resourceProhibitionTitle(res, props.game, dbCards, t),
      art: resourceProhibitionImage(res, props.game),
    })
  }
  const clue = clueProhibition(props.investigator)
  if (isProhibited(clue)) {
    out.push({
      key: 'clue',
      label: t('hud.investigatorHud.noClues'),
      title: clueProhibitionTitle(clue, dbCards, t),
      art: prohibitionImageId(clue),
    })
  }
  // The cause's name, as the sentence in the title names it; a code it cannot resolve is dropped.
  return out.map((b) => {
    const name = b.art ? logRefName({ cardCode: b.art, name: b.art }, dbCards) : undefined
    return { ...b, source: name && name !== b.art ? name : undefined }
  })
})

// The cause's card view (CardSheet), opened by its chip.
const viewing = ref<string | null>(null)
</script>

<template>
  <div class="hud-status-row">
    <button
      v-for="k in keys"
      :key="k.key"
      type="button"
      class="hud-status-chip"
      :class="{ 'hud-status-chip--can-interact': k.choice !== -1 }"
      :disabled="k.choice === -1"
      @click.stop="k.choice !== -1 && emit('choose', k.choice)"
    >
      <img :src="k.image" alt="" class="hud-status-chip__art" draggable="false" />{{ k.label }}
    </button>
    <span v-for="s in seals" :key="s.key" class="hud-status-chip">
      <img :src="s.image" alt="" class="hud-status-chip__art hud-status-chip__art--round" draggable="false" />{{ s.label }}
    </span>
    <span v-for="tk in tokens" :key="tk.key" class="hud-status-chip">
      <img :src="tk.image" alt="" class="hud-status-chip__art hud-status-chip__art--round" draggable="false" />{{ tk.label }}
    </span>
    <span v-for="inj in injuries" :key="inj.key" class="hud-status-chip">
      <span class="hud-status-chip__suit" aria-hidden="true">{{ inj.suit }}&#xFE0E;</span>{{ t('hud.investigatorHud.injury') }}
    </span>
    <button
      v-for="b in bans"
      :key="b.key"
      type="button"
      class="hud-status-chip hud-status-chip--ban"
      :title="b.title"
      :data-image-id="b.art"
      :disabled="!b.art"
      @click.stop="viewing = b.art ?? null"
    >
      <span class="hud-status-chip__suit" aria-hidden="true">⊘</span>{{ b.label }}<span v-if="b.art" class="hud-status-chip__ref"
        ><span class="card-chip-thumb"><img :src="thumbOf(cardImg(b.art), 48)" alt="" class="card-token-art" draggable="false" /></span
        ><span v-if="b.source" class="hud-status-chip__ref-name">{{ b.source }}</span></span
      >
    </button>
    <CardSheet v-if="viewing" :game="game" :code="viewing" @close="viewing = null" />
  </div>
</template>

<style scoped>
.hud-status-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.hud-status-row:empty {
  display: none;
}

/* The phone threat strip's chip (.hud-threats-section .hud-slot-cell, InvestigatorHudDock). */
.hud-status-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 0 0.3em 0 0.12em;
  border: 0;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.05);
  color: #bbb;
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  white-space: nowrap;
}
/* Not on offer is the chip's resting state, not a greyed-out button. */
button.hud-status-chip:disabled {
  opacity: 1;
  cursor: default;
}
/* Usable is drawn inside the chip (an inset ring on a gold wash): the strip scrolls sideways,
   which clips anything painted outside a chip. */
.hud-status-chip--can-interact {
  cursor: pointer;
  color: var(--usable);
  background: color-mix(in oklch, var(--usable) 22%, transparent);
  box-shadow: inset 0 0 0 1px var(--usable);
}

/* The card chip's picture (.card-chip-thumb): a key is a small upright plate, a seal or a
   token round. */
.hud-status-chip__art {
  flex: none;
  width: 0.95em;
  height: 1.25em;
  margin-right: 0.25em;
  border-radius: 2px;
  object-fit: cover;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
}
.hud-status-chip__art--round {
  width: 1.25em;
  border-radius: 50%;
  object-fit: contain;
  box-shadow: none;
}
.hud-status-chip__suit {
  margin-right: 0.2em;
  color: color-mix(in oklch, var(--threat) 45%, #f3b8b0);
}

/* The cause, read as the log names a card (LogPart's .log-ref). */
.hud-status-chip--ban {
  cursor: pointer;
}
.hud-status-chip__ref {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  margin-left: 0.4em;
  color: #f2e2be;
  font-weight: 700;
}
.hud-status-chip__ref-name {
  overflow: hidden;
  text-overflow: ellipsis;
  text-decoration: underline;
  text-decoration-color: rgba(208, 180, 124, 0.56);
  text-underline-offset: 0.24em;
}
</style>
