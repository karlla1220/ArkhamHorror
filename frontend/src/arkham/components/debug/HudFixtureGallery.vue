<script lang="ts" setup>
/* Dev-only: `#/games/<id>?hudFixture=<name>` draws every backend protocol
 * fixture on this game's board, one at a time. Game.vue stops answers from
 * reaching the server while this is open. */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Game } from '@/arkham/types/Game'
import { questionDecoder, type Question } from '@/arkham/types/Question'
import { fixtureEntries, rebindFixture, type FixtureEntry, type ProtocolSamples } from './hudFixtures'

const props = defineProps<{ game: Game; playerId: string }>()
const emit = defineEmits<{ apply: [question: Record<string, Question>] }>()
const route = useRoute()
const router = useRouter()

const entries = ref<FixtureEntry[]>([])
const error = ref<string | null>(null)
let applied: Record<string, Question> | null = null

const index = computed(() => {
  const wanted = String(route.query.hudFixture ?? '')
  const byName = entries.value.findIndex((e) => e.name === wanted)
  return byName >= 0 ? byName : Math.min(Math.max(Number(wanted) || 0, 0), Math.max(entries.value.length - 1, 0))
})
const entry = computed(() => entries.value[index.value] ?? null)

async function apply() {
  if (!entry.value) return
  try {
    const question = await questionDecoder.decodePromise(rebindFixture(entry.value.question, props.game, props.playerId))
    error.value = null
    applied = { [props.playerId]: question }
    emit('apply', applied)
  } catch (e) {
    error.value = String(e)
  }
}

function go(step: number) {
  const next = (index.value + step + entries.value.length) % entries.value.length
  router.replace({ query: { ...route.query, hudFixture: entries.value[next].name } })
}

onMounted(async () => {
  const samples = (await import('../../../../tests/fixtures/protocol/samples.json')).default as unknown as ProtocolSamples
  entries.value = fixtureEntries(samples)
})
watch(entry, apply)
// A server update replaces the board's question; put the fixture back.
watch(() => props.game.question, (q) => { if (applied && q !== applied) apply() })
</script>

<template>
  <div class="hud-fixture-gallery" data-testid="hud-fixture-gallery">
    <button @click="go(-1)">◀</button>
    <select :value="index" @change="go(Number(($event.target as HTMLSelectElement).value) - index)">
      <option v-for="(e, i) in entries" :key="e.name" :value="i">{{ i }} · {{ e.name }}</option>
    </select>
    <button @click="go(1)">▶</button>
    <span v-if="error" class="error">{{ error }}</span>
  </div>
</template>

<style scoped>
.hud-fixture-gallery {
  position: fixed;
  top: 4px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100000;
  display: flex;
  gap: 4px;
  align-items: center;
  padding: 4px 8px;
  background: rgba(0, 0, 0, 0.8);
  color: #fff;
  border: 1px dashed #f0a;
  font: 12px monospace;
}
.error { color: #f66; max-width: 40vw; }
</style>
