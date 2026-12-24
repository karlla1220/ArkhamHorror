<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFinePointer } from '@/arkham/composables/useLayout'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useDbCardStore } from '@/stores/dbCards'
import { sourceCardCode } from '@/arkham/cardImages'
import type { AdditionalActionInfo, Investigator } from '@/arkham/types/Investigator'
import type { Game } from '@/arkham/types/Game'

/* An investigator's actions as the action glyphs: the turn's actions (lit while left, red where a
 * modifier forbids the last ones), extra actions (a press spends an effect's own), and spent extra
 * actions as empty slots (Leo De Luca reads as four). One markup for the desktop card's corner and
 * the phone sheet's heading; where it sits is the caller's. A slot holds the caller's extras
 * (the debug +/-). */
const props = defineProps<{ game: Game; playerId: string; investigator: Investigator; blocked: number }>()
const emit = defineEmits<{ choose: [index: number] }>()
const { t } = useI18n()
const cards = useDbCardStore()
const { choicesForEntity } = useActionHub(() => props.game, () => props.playerId)

const slots = computed(() => Math.max(3, props.investigator.remainingActions ?? 0))
const extra = computed(() => props.investigator.additionalActions ?? [])
const used = computed(() => props.investigator.usedAdditionalActions ?? [])
const total = computed(() => slots.value + extra.value.length + used.value.length)
const title = computed(() => t('hud.investigatorHud.actionsLeft', { n: props.investigator.remainingActions + extra.value.length, max: total.value }))

// Who granted an extra action and whether it is limited (Daisy Walker: Tome abilities only).
function extraTitle(action: AdditionalActionInfo): string {
  const key = action.tag === 'AnyAdditionalAction' ? 'extraAction' : 'restrictedExtraAction'
  return t(`hud.investigatorHud.${key}`, { source: cards.getCardName(action.label) })
}
function extraArt(action: AdditionalActionInfo): string | undefined {
  return action.source ? (sourceCardCode(action.source, props.game) ?? undefined) : undefined
}
// A mark that explains itself (theme mark-tooltip): a finger's press stays here, off the card under
// it; a mouse has read it by hovering. The empty title keeps the row's own from showing beside it.
const finePointer = useFinePointer()
const markAttrs = (label: string) => ({
  role: 'img', 'aria-label': label, title: '', 'data-explains': '',
  onClick: (e: Event) => { if (!finePointer.value) e.stopPropagation() },
})
// The interpreter names the effect an EffectActionButton runs as its source.
function effectChoice(effectId: string): number {
  return choicesForEntity(effectId)[0]?.index ?? -1
}
</script>

<template>
  <!-- More than four shrink so five or six still fit. -->
  <div :class="['hud-acts', { 'hud-acts--many': total > 4 }]" :title="title">
    <i
      v-for="n in slots"
      :key="n"
      class="hud-act"
      :class="{ 'hud-act--on': n <= investigator.remainingActions, 'hud-act--blocked': n <= blocked }"
      v-bind="n <= blocked ? markAttrs(t('gameUi.actionBlocked')) : {}"
      v-tooltip="n <= blocked ? { content: t('gameUi.actionBlocked'), theme: 'mark-tooltip' } : undefined"
    />
    <template v-for="(action, idx) in extra" :key="`add-${idx}`">
      <button
        v-if="action.tag === 'EffectAction'"
        type="button"
        class="hud-act hud-act--extra"
        :class="{ 'hud-act--on': effectChoice(action.contents[1]) !== -1 }"
        v-tooltip="action.contents[0]"
        @click.stop="effectChoice(action.contents[1]) !== -1 && emit('choose', effectChoice(action.contents[1]))"
      />
      <i
        v-else
        class="hud-act hud-act--extra hud-act--on"
        :class="{ 'hud-act--restricted': action.tag !== 'AnyAdditionalAction' }"
        v-bind="markAttrs(extraTitle(action))"
        v-tooltip="{ content: extraTitle(action), theme: 'mark-tooltip' }"
        :data-image-id="extraArt(action)"
        :data-card-overlay-above="extraArt(action) ? 'true' : undefined"
      />
    </template>
    <i
      v-for="(action, idx) in used"
      :key="`used-${idx}`"
      class="hud-act hud-act--extra"
      :class="{ 'hud-act--restricted': action.tag !== 'AnyAdditionalAction' }"
      v-bind="markAttrs(extraTitle(action))"
      v-tooltip="{ content: extraTitle(action), theme: 'mark-tooltip' }"
    />
    <slot />
  </div>
</template>

<style scoped>
.hud-acts--many .hud-act::before {
  font-size: 15px;
}

/* Official action glyph from the Arkham icon font. */
.hud-act {
  padding: 0;
  border: 0;
  background: none;
  color: rgba(255, 255, 255, 0.22);
  font-style: normal;
  line-height: 1;
}

.hud-act::before {
  font-family: 'Arkham';
  content: '\0049';
  font-size: 21px;
}

/* Taller than its glyph for a finger; the row stays as it was. */
.hud-act[data-explains] {
  padding-block: 8px;
  margin-block: -8px;
  cursor: help;
}

.hud-act--on {
  color: var(--usable);
  text-shadow: 0 0 8px color-mix(in oklch, var(--usable) 55%, transparent);
}

.hud-act--blocked {
  color: rgba(214, 90, 80, 0.75);
  text-shadow: none;
}

.hud-act--extra {
  position: relative;
}

.hud-act--extra::after {
  content: '+';
  position: absolute;
  top: -5px;
  right: -4px;
  font-size: 12px;
  font-weight: 900;
}

/* Limited extra action (spend only on certain abilities / cards): violet, not gold. */
.hud-act--restricted.hud-act--on {
  color: #c9a4ff;
  text-shadow: 0 0 8px rgba(201, 164, 255, 0.55);
}

button.hud-act--extra.hud-act--on {
  cursor: pointer;
}
</style>
