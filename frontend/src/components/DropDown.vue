<script setup lang="ts">
import { inject, ref } from 'vue';
import { handleEmbeddedI18n } from '@/arkham/i18n';
import { useI18n } from 'vue-i18n';
import WideCardTile from '@/arkham/components/WideCardTile.vue';

const { t } = useI18n()

interface Props {
  options: string[]
}

/* A few options are text choice rows, a press picks (AGENTS.md, Screen rules: text choices);
 * a long list (traits, cards) stays a list to pick from, its button in the screen's foot. */
const FEW = 5

const choice = ref<number | null>(null)
const choiceFoot = inject<string | null>('choiceFoot', null)

defineProps<Props>()
const emit = defineEmits(['choose'])

const submit = function() {
  const option = choice.value
  if (option !== null) {
    emit('choose', option)
  }
}

const formatOption = function(option: string): string {
  return handleEmbeddedI18n(option, t)
}
</script>

<template>
  <div v-if="options.length <= FEW" class="dropdown-rows">
    <WideCardTile
      v-for="(option, idx) in options"
      :key="idx"
      :title="formatOption(option)"
      @click="emit('choose', idx)"
    />
  </div>
  <form v-else id="dropdown-form" @submit.prevent="submit">
    <select v-model="choice">
      <option :value="null" disabled>{{ t('ChooseOne') }}</option>
      <option v-for="(option, idx) in options" :value="idx" :key="idx">{{formatOption(option)}}</option>
    </select>
    <Teleport defer :to="choiceFoot ?? 'body'" :disabled="!choiceFoot">
      <button type="submit" form="dropdown-form" :disabled="choice === null">{{ t('Choose') }}</button>
    </Teleport>
  </form>
</template>

<style scoped>
.dropdown-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
