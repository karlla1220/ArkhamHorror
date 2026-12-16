<script lang="ts" setup>
/* What each of an enemy's keywords does, one line each: the hover overlay (a mouse) and the
 * card view (a finger) both show it. The name takes --keyword-guide-name, so the parchment
 * overlay and the dark card view each colour it for their ground. */
import type { GuidedKeywordRow } from '@/arkham/interpreter/enemyKeywords'

defineProps<{ rows: GuidedKeywordRow[] }>()
</script>

<template>
  <ul class="keyword-guide">
    <li v-for="k in rows" :key="k.keyword" class="keyword-guide__row" :class="{ 'keyword-guide__row--removed': k.removed }">
      <b class="keyword-guide__name">{{ $t(`hud.keyword.${k.keyword}.name`) }}</b>
      <span class="keyword-guide__rule">{{ $t(`hud.keyword.${k.keyword}.rule`) }}</span>
      <span v-if="k.added" class="keyword-guide__tag">{{ $t('hud.keyword.added') }}</span>
      <span v-if="k.removed" class="keyword-guide__tag">{{ $t('hud.keyword.removed') }}</span>
    </li>
  </ul>
</template>

<style scoped>
.keyword-guide {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-family: sans-serif;
  line-height: 1.4;
  white-space: normal;
}
.keyword-guide__row {
  margin: 0;
  padding: 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}
.keyword-guide__name {
  flex: none;
  color: var(--keyword-guide-name, #7a1c1c);
}
/* One line: the rules are written short; a narrow screen cuts the end rather than wrap. */
.keyword-guide__rule {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.keyword-guide__tag {
  flex: none;
  font-size: 0.85em;
  background: #2b5d8a;
  color: #fff;
  border-radius: 3px;
  padding: 0 4px;
}
.keyword-guide__row--removed {
  opacity: 0.55;
}
.keyword-guide__row--removed .keyword-guide__name {
  text-decoration: line-through;
}
</style>
