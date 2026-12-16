<script lang="ts" setup>
/* 쓰러질 예정: a card whose assigned damage or horror already defeats it (assetWillBeDefeated), as
 * a stamp across the card. One look wherever it shows (the HUD tile, the assignment screen); where
 * it sits is the caller's (position it with a class). The tilt is `rotate`, not `transform`, so a
 * caller's translate for centring keeps it. */
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <span class="will-be-defeated-stamp">{{ t('gameUi.willBeDefeated') }}</span>
</template>

<style scoped>
.will-be-defeated-stamp {
  rotate: -8deg;
  padding: 1px 8px;
  border-radius: 3px;
  border: 1px solid color-mix(in oklch, var(--threat) 80%, transparent);
  background: rgba(8, 11, 18, 0.6);
  color: #f3b8b0;
  font-size: 0.66rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  white-space: nowrap;
  pointer-events: none;
}
</style>
