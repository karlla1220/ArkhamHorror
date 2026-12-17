<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dropdown } from 'floating-vue'
import StackPopoverCard from '@/arkham/ux/components/StackPopoverCard.vue'
import type { StackIndicatorGroup } from '@/arkham/agendaActStack'

const { t } = useI18n()
// The groups come from deckStack (agendaActStack.ts): completed, current and remaining, by stage.
const props = defineProps<{
  label: string
  groups: StackIndicatorGroup[]
  placement?: 'top' | 'bottom' | 'left' | 'right'
}>()

const pips = computed(() => props.groups.map((group) => group.state))
// Only the cards already seen (completed, current) show their faces: a card still to come is a
// spoiler (a later act's title and text, a branch not taken), so the popover counts them instead.
// That includes one sharing the current card's stage.
const seen = (image: StackIndicatorGroup['images'][number]) => image.current || image.passed
const popoverGroups = computed(() =>
  props.groups.map((group) => ({ ...group, images: group.images.filter(seen) })).filter((group) => group.images.length > 0),
)
const toCome = computed(() => props.groups.reduce((n, group) => n + group.images.filter((image) => !seen(image)).length, 0))
const hasCardGroups = computed(() => popoverGroups.value.some((group) => group.images.length > 1))
// Anything to see beyond the current card: a card already passed, or the count still to come.
const expandable = computed(() => popoverGroups.value.length > 1 || hasCardGroups.value || toCome.value > 0)
const placement = computed(() => props.placement ?? 'bottom')

const currentPosition = computed(() => pips.value.findIndex((state) => state === 'current') + 1)

const tooltip = computed(() => {
  const base = `${props.label} ${currentPosition.value} / ${pips.value.length}`
  return expandable.value ? t('gameUi.clickToViewDeck', { base }) : base
})
</script>

<template>
  <Dropdown
    :placement="placement"
    :distance="8"
    :disabled="!expandable"
    :triggers="['click']"
    theme="stack-indicator-popover"
  >
    <!-- A caller may draw its own trigger (the top bar's banner track); the popover is the same. -->
    <slot name="trigger" :expandable="expandable" :tooltip="tooltip">
      <div
        class="stack-indicator"
        :class="{ 'is-expandable': expandable }"
        v-tooltip="tooltip"
      >
        <span
          v-for="(state, i) in pips"
          :key="i"
          class="pip"
          :class="`pip--${state}`"
        />
      </div>
    </slot>
    <template #popper>
      <div class="stack-popover" :class="{ 'stack-popover--grouped': hasCardGroups }">
        <div
          v-for="(group, groupIndex) in popoverGroups"
          :key="`${group.label}-${groupIndex}`"
          class="stack-popover__group"
          :class="{ 'stack-popover__group--multi': group.images.length > 1 }"
        >
          <div
            v-if="hasCardGroups"
            class="stack-popover__group-label"
            :class="{ 'stack-popover__group-label--hidden': group.images.length === 1 }"
          >
            {{ group.label }} ×{{ group.images.length }}
          </div>
          <div class="stack-popover__group-cards">
            <StackPopoverCard
              v-for="(image, imageIndex) in group.images"
              :key="`${group.label}-${imageIndex}`"
              :src="image.src"
              :back="image.back"
              :passed="image.passed"
              :current="image.current"
            />
          </div>
        </div>
        <div v-if="toCome > 0" class="stack-popover__to-come">{{ t('gameUi.stackRemaining', { count: toCome }) }}</div>
      </div>
    </template>
  </Dropdown>
</template>

<style scoped>
.stack-indicator {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 8px 5px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(4px);
  user-select: none;
  align-self: center;
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: background 0.15s ease, border-color 0.15s ease;
}

.stack-indicator.is-expandable {
  cursor: pointer;
}

.stack-indicator.is-expandable:hover {
  background: rgba(0, 0, 0, 0.55);
  border-color: rgba(255, 255, 255, 0.25);
}

.pip {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.55);
  background: transparent;
  transition: transform 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}

.pip--completed {
  background: rgba(255, 255, 255, 0.55);
  border-color: rgba(255, 255, 255, 0.55);
}

.pip--current {
  background: #fff;
  border-color: #fff;
  transform: scale(1.2);
  box-shadow: 0 0 3px rgba(255, 255, 255, 0.3);
}

.pip--remaining {
  background: transparent;
  border-color: rgba(255, 255, 255, 0.35);
}

.stack-popover {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  padding: 10px;
  max-width: 80vw;
  overflow-x: auto;
}

.stack-popover__group {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid transparent;
  border-radius: 8px;
}

.stack-popover--grouped .stack-popover__group {
  padding: 6px;
}

.stack-popover__group--multi {
  border-color: rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
}

.stack-popover__group-label {
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1;
  color: rgba(255, 255, 255, 0.82);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.stack-popover__group-label--hidden {
  visibility: hidden;
}

.stack-popover__group-cards {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: 6px;
}

/* The cards still to come, as a count beside the faces already seen. */
.stack-popover__to-come {
  padding: 0 6px;
  white-space: nowrap;
  font-size: 0.85rem;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.82);
}
</style>

<style>
.v-popper--theme-stack-indicator-popover .v-popper__inner {
  background: rgba(15, 15, 20, 0.92);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  color: #fff;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
}

.v-popper--theme-stack-indicator-popover .v-popper__arrow-outer {
  border-color: rgba(255, 255, 255, 0.12);
}

.v-popper--theme-stack-indicator-popover .v-popper__arrow-inner {
  border-color: rgba(15, 15, 20, 0.92);
}
</style>
