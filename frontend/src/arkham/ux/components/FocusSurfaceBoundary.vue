<script lang="ts" setup>
import { onErrorCaptured, ref, watch } from 'vue'

const props = defineProps<{
  name: string
  resetKey?: string | number
}>()

const capturedError = ref<Error | null>(null)

watch(
  () => props.resetKey,
  () => {
    capturedError.value = null
  },
)

onErrorCaptured((err) => {
  capturedError.value = err instanceof Error ? err : new Error(String(err))
  console.error(`[FocusSurfaceBoundary:${props.name}]`, err)
  return false
})
</script>

<template>
  <slot v-if="!capturedError" />
  <div v-else class="surface-error-fallback" role="alert">
    <span>{{ name }} render error</span>
    <button type="button" @click="capturedError = null">Retry</button>
  </div>
</template>

<style scoped>
.surface-error-fallback {
  position: fixed;
  bottom: 12px;
  right: 60px;
  z-index: 1300;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid rgba(240, 110, 96, 0.7);
  background: rgba(58, 18, 18, 0.94);
  color: #ffe8e2;
  font-size: 0.76rem;
}

.surface-error-fallback button {
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid rgba(255, 200, 180, 0.5);
  background: rgba(120, 32, 32, 0.9);
  color: #fff;
  font-size: 0.72rem;
  cursor: pointer;
}
</style>
