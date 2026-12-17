<script setup lang="ts">
import { handleEmbeddedI18n } from '@/arkham/i18n';
import { useI18n } from 'vue-i18n';
import WideCardTile from '@/arkham/ux/components/WideCardTile.vue';

const { t, te } = useI18n()

interface Props {
  options: string[]
}

/* Every option a text choice row, a press picks (AGENTS.md, Screen rules: text choices), however
 * many: a long list scrolls in the screen between its fixed head and foot, as every choice list
 * does, rather than turning into a different control by count or screen height. */
defineProps<Props>()
const emit = defineEmits(['choose'])

// A trait (Molly Maxwell, a customizable card's trait) comes as the engine's display words
// ("Dark Young"): its `trait.*` name when there is one, as ModifierChip reads it.
const formatOption = (option: string): string => {
  if (option.startsWith('$')) return handleEmbeddedI18n(option, t)
  const key = `trait.${option.replace(/\s+/g, '')}`
  return te(key) ? t(key) : handleEmbeddedI18n(option, t)
}
</script>

<template>
  <div class="dropdown-rows">
    <WideCardTile
      v-for="(option, idx) in options"
      :key="idx"
      :title="formatOption(option)"
      @click="emit('choose', idx)"
    />
  </div>
</template>

<style scoped>
.dropdown-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
