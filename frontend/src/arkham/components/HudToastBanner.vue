<script lang="ts" setup>
import { useHudToast } from '@/arkham/composables/useHudToast'

const { toasts, dismissHudToast } = useHudToast()
</script>

<template>
  <Teleport to="body">
    <div v-if="toasts.length > 0" class="hud-toast-stack" role="status" aria-live="polite">
      <TransitionGroup name="hud-toast-fade">
        <div
          v-for="item in toasts"
          :key="item.id"
          class="hud-toast"
          :class="`hud-toast--${item.tone}`"
          @click="dismissHudToast(item.id)"
        >
          <span class="hud-toast__icon" aria-hidden="true">
            {{ item.tone === 'success' ? '✓' : '✦' }}
          </span>
          <div class="hud-toast__body">
            <div class="hud-toast__title">{{ item.title }}</div>
            <div v-if="item.detail" class="hud-toast__detail">{{ item.detail }}</div>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.hud-toast-stack {
  position: fixed;
  top: 64px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 965;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  max-width: min(520px, 90vw);
  pointer-events: none;
}

.hud-toast {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 15px;
  border-radius: 9px;
  border: 1px solid rgba(124, 214, 152, 0.65);
  background: linear-gradient(180deg, rgba(20, 32, 26, 0.96), rgba(13, 21, 18, 0.96));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
  color: #f3f7f0;
  cursor: pointer;
}

.hud-toast--info {
  border-color: rgba(212, 184, 118, 0.65);
  background: linear-gradient(180deg, rgba(28, 25, 19, 0.96), rgba(18, 16, 13, 0.96));
}

.hud-toast__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(74, 178, 108, 0.25);
  border: 1px solid rgba(124, 214, 152, 0.7);
  color: #9bf2b7;
  font-size: 0.78rem;
  font-weight: 800;
  flex-shrink: 0;
}

.hud-toast--info .hud-toast__icon {
  background: rgba(212, 184, 118, 0.22);
  border-color: rgba(212, 184, 118, 0.7);
  color: #f4dc9e;
}

.hud-toast__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.hud-toast__title {
  font-size: 0.8rem;
  font-weight: 800;
  color: #eef9f0;
  line-height: 1.25;
}

.hud-toast__detail {
  font-size: 0.74rem;
  font-weight: 600;
  color: #cfe4d4;
  line-height: 1.3;
}

.hud-toast-fade-enter-active,
.hud-toast-fade-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.hud-toast-fade-enter-from,
.hud-toast-fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
