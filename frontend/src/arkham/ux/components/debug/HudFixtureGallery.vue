<script lang="ts" setup>
/* Dev-only gallery on a real board, opened from Game.vue:
 *  - `?hudFixture=<name>`: backend protocol fixtures, one question at a time;
 *  - `?hudCorpus&hudFixture=<name>`: whole captured games from
 *    `harness/corpus/triage.mjs --view` (new question signatures).
 * Game.vue keeps the board read-only while this is open. */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { gameDecoder, type Game } from '@/arkham/types/Game'
import { questionDecoder, type Question } from '@/arkham/types/Question'
import { fixtureEntries, rebindFixture, type ProtocolSamples } from './hudFixtures'

type Entry = { name: string; question?: unknown; file?: string; playerId?: string }

const props = defineProps<{ game: Game; playerId: string }>()
const emit = defineEmits<{
  apply: [question: Record<string, Question>]
  replace: [game: Game, playerId: string]
}>()
const route = useRoute()
const router = useRouter()
const corpus = route.query.hudCorpus !== undefined

const entries = ref<Entry[]>([])
const error = ref<string | null>(null)
let applied: unknown = null

const index = computed(() => {
  const wanted = String(route.query.hudFixture ?? '')
  const byName = entries.value.findIndex((e) => e.name === wanted)
  return byName >= 0 ? byName : Math.min(Math.max(Number(wanted) || 0, 0), Math.max(entries.value.length - 1, 0))
})
const entry = computed(() => entries.value[index.value] ?? null)

async function apply() {
  const e = entry.value
  if (!e) return
  try {
    if (corpus) {
      const raw = await (await fetch(`/harness/corpus/view/${e.file}`)).json()
      const game = await gameDecoder.decodePromise(raw)
      applied = game
      emit('replace', game, e.playerId ?? props.playerId)
    } else {
      const question = await questionDecoder.decodePromise(rebindFixture(e.question, props.game, props.playerId))
      applied = { [props.playerId]: question }
      emit('apply', applied as Record<string, Question>)
    }
    error.value = null
  } catch (err) {
    error.value = String(err)
  }
}

function go(step: number) {
  const next = (index.value + step + entries.value.length) % entries.value.length
  router.replace({ query: { ...route.query, hudFixture: entries.value[next].name } })
}

onMounted(async () => {
  if (corpus) {
    entries.value = await (await fetch('/harness/corpus/view/index.json')).json()
  } else {
    const samples = (await import('../../../../../tests/fixtures/protocol/samples.json')).default as unknown as ProtocolSamples
    entries.value = fixtureEntries(samples)
  }
})
watch(entry, apply)
// A server update replaces the board; put the fixture back.
watch(
  () => (corpus ? props.game : props.game.question),
  (now) => { if (applied && now !== applied) apply() },
)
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
  max-width: 90vw;
  padding: 4px 8px;
  background: rgba(0, 0, 0, 0.8);
  color: #fff;
  border: 1px dashed #f0a;
  font: 12px monospace;
}
.hud-fixture-gallery select { max-width: 70vw; }
.error { color: #f66; max-width: 40vw; }
</style>
