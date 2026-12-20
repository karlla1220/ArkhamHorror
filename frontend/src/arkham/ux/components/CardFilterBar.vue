<script lang="ts" setup>
/* The one line over many cards to choose (useCardFilter): their types, and a magnifier that opens
 * a search by name. The whole collection has its own, fuller filters (CardChoicePicker). */
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import LineIcon from '@/arkham/ux/components/LineIcon.vue'
import type { CardFilter } from '@/arkham/composables/useCardFilter'

const props = defineProps<{ filter: CardFilter }>()
const { t } = useI18n()
const searching = ref(props.filter.query !== '')
const input = ref<HTMLInputElement | null>(null)
function toggleSearch() {
  searching.value = !searching.value
  if (searching.value) void nextTick(() => input.value?.focus())
  else props.filter.query = ''
}
</script>

<template>
  <div class="card-filter" @keydown.stop>
    <div class="card-filter__line">
      <template v-if="filter.types.length">
        <button type="button" :aria-pressed="filter.type === ''" @click="filter.setType('')">{{ t('questionFilter.all') }}</button>
        <button v-for="k in filter.types" :key="k.key" type="button" :aria-pressed="filter.type === k.key" @click="filter.setType(k.key)">{{ k.name }}</button>
      </template>
      <button type="button" class="card-filter__search" :aria-pressed="searching" :aria-label="t('questionFilter.search')" @click="toggleSearch"><LineIcon name="zoom" /></button>
    </div>
    <input v-if="searching" ref="input" v-model="filter.query" type="search" :placeholder="t('questionFilter.searchPlaceholder')" :aria-label="t('questionFilter.search')" />
  </div>
</template>

<style scoped>
.card-filter {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-filter__line {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.card-filter button {
  flex: 1 1 56px;
  max-width: 110px;
  min-height: 44px;
  margin: 0;
  padding: 0 6px;
  border: 1px solid color-mix(in srgb, var(--usable) 35%, transparent);
  border-radius: 8px;
  background: rgba(10, 12, 18, 0.72);
  color: var(--gothic-gold-bright);
  font: 600 0.9rem 'Noto Sans', sans-serif;
  white-space: nowrap;
  cursor: pointer;
}
.card-filter button[aria-pressed='true'] {
  border-color: var(--usable);
  background: color-mix(in srgb, var(--usable) 18%, rgba(10, 12, 18, 0.72));
}
.card-filter button.card-filter__search {
  flex: 0 0 46px;
}
.card-filter input {
  width: 100%;
  max-width: 480px;
  min-height: 44px;
  margin: 0;
  padding: 0 12px;
  box-sizing: border-box;
  border: 1px solid color-mix(in srgb, var(--usable) 35%, transparent);
  border-radius: 8px;
  background: rgba(10, 12, 18, 0.72);
  color: var(--gothic-gold-bright);
  /* Under 16px a phone zooms the page into the field. */
  font: 16px 'Noto Sans', sans-serif;
}
</style>
