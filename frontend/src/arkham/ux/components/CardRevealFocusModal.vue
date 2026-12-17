<script lang="ts" setup>
import { encounterBack, playerBack } from '@/arkham/cardArt'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { portraitThumb } from '@/arkham/cardImages'
import FocusStage from '@/arkham/ux/components/FocusStage.vue'
import { computed, nextTick, ref, watch, type CSSProperties } from 'vue'
import { takeEncounterDraw } from '@/arkham/cardFlight'
import { useI18n } from 'vue-i18n'
import { imgsrc } from '@/arkham/helpers'
import CardView from '@/arkham/ux/components/Card.vue'
import SceneEnemyCard from '@/arkham/ux/components/SceneEnemyCard.vue'
import { useCardText } from '@/arkham/composables/useCardText'
import { asCardCode, cardId, toCardContents, type Card } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import { TokenType } from '@/arkham/types/Token'
import { enemyHealthReading } from '@/arkham/enemyHealth'
import { playSfx } from '@/arkham/sfx'

const props = defineProps<{
  game: Game
  playerId: string
  title: string
  card: Card
  cardStyle?: CSSProperties
  // This seat has a question waiting behind the reveal (Game.vue, from the backend's last question).
  questionWaiting?: boolean
}>()

const emit = defineEmits<{
  continue: []
}>()

const { t } = useI18n()

const currentCardId = computed(() => cardId(props.card))
// Each card revealed turns over with a sound (sfx.ts).
watch(currentCardId, () => playSfx('cardFlip'), { immediate: true })

// An encounter card this seat drew by pressing the deck's back (TargetPromptBar) flies in
// from where that back stood, then turns over: the draw and the reveal read as one card.
const cardPane = ref<HTMLElement | null>(null)
watch(currentCardId, async () => {
  if (props.card.tag !== 'EncounterCard') return
  const from = takeEncounterDraw()
  await nextTick()
  const pane = cardPane.value
  if (!from || !pane || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const to = pane.getBoundingClientRect()
  if (to.width === 0) return
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  pane.animate(
    [{ transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})` }, { transform: 'none' }],
    { duration: 420, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' },
  )
}, { immediate: true })

// Who drew it: the treachery's own drawnBy in the state.
const drawer = computed(() => {
  const id = Object.values(props.game.treacheries ?? {}).find((tr) => tr.cardId === currentCardId.value)?.drawnBy ?? null
  return id ? props.game.investigators[id] ?? null : null
})
const drawerName = computed(() => (drawer.value ? localizedInvestigatorName(drawer.value.name.title) : ''))
// "Revelation" alone does not say whose: put the name in front unless the title has it.
const eyebrow = computed(() =>
  drawerName.value && !props.title.includes(drawerName.value) ? `${drawerName.value} — ${props.title}` : props.title,
)

const rawCode = computed(() => asCardCode(props.card))
const contents = computed(() => toCardContents(props.card))
const isFlipped = computed(() => Boolean(contents.value.isFlipped))

// The printed face, shared with the card view (CardSheet.vue).
const { cleanCode, dbCard, title: cardTitle, subname: cardSubname, typeLabel: cardTypeLabel, traits: cardTraits, textHtml: cardTextHtml, flavor: cardFlavor } =
  useCardText(rawCode, isFlipped, computed(() => props.title))

// The revealed enemy's attack, drawn after the stat line as its two tokens (as the threat area does).
const tokenArt = { damage: imgsrc('tokens/damage-token.png'), horror: imgsrc('tokens/horror-token.png') }
const liveAttack = computed<{ damage: number; horror: number } | null>(() => {
  const enemy = Object.values(props.game.enemies ?? {}).find((e) => e.cardId === currentCardId.value)
  if (!enemy || ((enemy.healthDamage ?? 0) === 0 && (enemy.sanityDamage ?? 0) === 0)) return null
  return { damage: enemy.healthDamage ?? 0, horror: enemy.sanityDamage ?? 0 }
})

// Live stat line if this card corresponds to an Enemy or Location on the board
const liveStatsLine = computed<string | null>(() => {
  const cid = currentCardId.value
  const enemy = Object.values(props.game.enemies ?? {}).find((e) => e.cardId === cid)
  if (enemy) {
    const parts: string[] = []
    if (enemy.modifiedFight !== null && enemy.modifiedFight !== undefined) {
      parts.push(t('hud.picker.enemyFight', { value: enemy.modifiedFight }))
    }
    const health = enemyHealthReading(enemy)
    if (health.max !== null) {
      parts.push(t('hud.picker.enemyHealth', { current: health.left, max: health.max }))
    }
    if (enemy.modifiedEvade !== null && enemy.modifiedEvade !== undefined) {
      parts.push(t('hud.picker.enemyEvade', { value: enemy.modifiedEvade }))
    }
    return parts.length > 0 || liveAttack.value ? parts.join(' · ') : null
  }
  const location = Object.values(props.game.locations ?? {}).find((l) => l.cardId === cid)
  if (location && location.revealed) {
    const parts: string[] = []
    if (location.shroud !== null && location.shroud !== undefined) {
      parts.push(t('hud.revealModal.shroud', { value: location.shroud }))
    }
    const clues = location.tokens?.[TokenType.Clue] ?? 0
    if (clues > 0) {
      parts.push(t('hud.revealModal.clues', { value: clues }))
    }
    return parts.length > 0 ? parts.join(' · ') : null
  }
  return null
})

const cardBackSrc = computed(() =>
  props.card.tag === 'PlayerCard'
    ? playerBack()
    : encounterBack(),
)

const isEnemyCard = computed(() => dbCard.value?.type_code === 'enemy')

// An enemy shows as its wide scene card when one is baked; otherwise (or until it fails) the flip below.
const sceneArtId = computed(() => (isFlipped.value ? `${cleanCode.value}b` : cleanCode.value))
const sceneEnemy = computed(() => Object.values(props.game.enemies ?? {}).find((e) => e.cardId === currentCardId.value) ?? null)
const sceneMissing = ref(false)
watch(sceneArtId, () => { sceneMissing.value = false })
const isTreacheryCard = computed(
  () => dbCard.value?.type_code === 'treachery' || dbCard.value?.subtype_code === 'weakness' || dbCard.value?.subtype_code === 'basicweakness',
)
</script>

<template>
  <!-- Each reveal is its own question: a new card opens a minimised stage again. -->
  <FocusStage
    class="crf-backdrop"
    :class="{ 'crf-backdrop--threat': isEnemyCard || isTreacheryCard }"
    :label="`${title} — ${cardTitle}`"
    :eyebrow="eyebrow"
    :title="cardTitle"
    :tone="isEnemyCard || isTreacheryCard ? 'threat' : 'default'"
    :z="1000"
    :question="currentCardId"
  >
    <template #card>
      <!-- Preserves CardView & the card-flight view-transition -->
      <div ref="cardPane" class="crf-card-pane">
        <div v-if="isEnemyCard && !sceneMissing" class="crf-scene" :style="cardStyle">
          <SceneEnemyCard
            :artId="sceneArtId"
            :enemy="sceneEnemy"
            @missing="sceneMissing = true"
          />
        </div>
        <div v-else class="crf-card-flip" :style="cardStyle">
          <div class="crf-card-lift">
            <div class="crf-card-turn">
              <CardView
                :game="game"
                :card="card"
                :playerId="playerId"
                :allowAbilityButtons="false"
                :allowInteractions="false"
                noOverlay
              />
              <img class="card back no-overlay" :src="cardBackSrc" alt="" />
            </div>
          </div>
        </div>
      </div>
    </template>

    <template v-if="drawer" #lead>
      <img :src="portraitThumb(drawer.cardCode, '', 70)" alt="" class="crf-portrait" />
    </template>
    <template v-if="cardSubname" #heading>
      <div class="crf-subname">{{ cardSubname }}</div>
    </template>

    <div v-if="cardTypeLabel || cardTraits" class="crf-meta">
      <span v-if="cardTypeLabel" class="crf-meta__type">{{ cardTypeLabel }}</span>
      <span v-if="cardTypeLabel && cardTraits" aria-hidden="true">·</span>
      <span v-if="cardTraits" class="crf-meta__traits">{{ cardTraits }}</span>
    </div>

    <div v-if="liveStatsLine !== null" class="crf-stats-pill">
      {{ liveStatsLine }}<template v-if="liveAttack"><template v-if="liveStatsLine"> · </template>{{ t('hud.investigatorHud.attackShort') }}
        <span class="crf-attack"><img :src="tokenArt.damage" alt="" />{{ liveAttack.damage }}</span>
        <span class="crf-attack crf-attack--horror"><img :src="tokenArt.horror" alt="" />{{ liveAttack.horror }}</span></template>
    </div>

    <div v-if="cardTextHtml" class="crf-rules" v-html="cardTextHtml" />

    <blockquote v-if="cardFlavor" class="crf-flavor" v-html="cardFlavor" />

    <template #actions>
      <button
        type="button"
        class="fs-primary crf-continue-btn"
        :class="{ 'crf-continue-btn--waiting': questionWaiting }"
        @click="emit('continue')"
      >
        {{ t('hud.revealModal.continue') }} →
      </button>
    </template>

    <template #pill>
      <button type="button" @click="emit('continue')">
        {{ t('hud.revealModal.continue') }}
      </button>
    </template>
  </FocusStage>
</template>

<style scoped>
.crf-card-pane {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Static radial halo/shadow behind the card so 3D flip faces never re-rasterize
 * large blur box-shadows, and card-flight view-transition snapshots stay clean. */
.crf-card-pane::before {
  content: '';
  position: absolute;
  inset: -24px -28px;
  z-index: -1;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.78) 45%, transparent 100%);
  pointer-events: none;
}

/* The scenario acting on you: a dark-red ring on the card and a wider red halo. */
.crf-backdrop--threat .crf-card-pane::before {
  inset: -44px -48px;
  background: radial-gradient(
    closest-side,
    color-mix(in oklch, var(--threat) 55%, transparent) 30%,
    rgba(0, 0, 0, 0.74) 64%,
    transparent 100%
  );
}

.crf-backdrop--threat .crf-card-flip :deep(.card),
.crf-backdrop--threat .crf-card-flip .card.back {
  border: 2px solid var(--threat);
}

.crf-scene {
  position: relative;
  z-index: 1;
  width: min(420px, 42vw);
  animation: crf-scene-in 0.3s ease-out;
}

@keyframes crf-scene-in {
  from { opacity: 0; transform: scale(0.96); }
}

@media (prefers-reduced-motion: reduce) {
  .crf-scene { animation: none; }
}

.crf-card-flip {
  position: relative;
  z-index: 1;
  width: 280px;
  aspect-ratio: var(--card-aspect, 0.705);
  perspective: 900px;
}

/* One card turned whole, back to front. It waits out the stage's 0.2s fade-in
   (FocusStage) so the back is seen before it turns, eases out with a small
   overshoot, and lifts a little on the way. Only transform is animated. */
.crf-card-lift {
  position: absolute;
  inset: 0;
  animation: crf-lift 0.55s cubic-bezier(0.3, 0.7, 0.4, 1) 0.18s both;
}

.crf-card-turn {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  animation: crf-turn 0.55s cubic-bezier(0.25, 1.25, 0.45, 1) 0.18s both;
}

.crf-card-turn .card.back {
  width: 280px;
  border-radius: 14px;
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  transform: rotateY(180deg);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
}

.crf-card-turn :deep(.card-container) {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
}

.crf-card-flip :deep(.card) {
  width: 280px !important;
  min-width: 0 !important;
  border-radius: 14px;
  margin: 0;
  border: 2px solid var(--gothic-brass-strong);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
}

.crf-portrait {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
  border: 1.5px solid var(--gothic-brass-strong);
}

.crf-subname {
  font-size: 0.86rem;
  font-style: italic;
  opacity: 0.8;
}

.crf-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 0.84rem;
  color: var(--gothic-gold);
}

.crf-meta__type {
  font-weight: 800;
}

.crf-meta__traits {
  font-style: italic;
  font-weight: 700;
}

.crf-stats-pill {
  align-self: flex-start;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--gothic-brass);
  background: rgba(10, 12, 18, 0.72);
  font-size: 0.82rem;
  font-weight: 800;
  text-shadow: none;
}

.crf-attack {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font: 400 0.9rem / 1 Arkham, Georgia, serif;
  font-variant-numeric: lining-nums tabular-nums;
  vertical-align: -1px;
}

/* The damage token sets the height; the horror token keeps its scale (tokens.css). */
.crf-attack img {
  width: auto;
  height: 14px;
}

.crf-attack--horror img {
  height: calc(14px * var(--horror-token-height));
}

.crf-rules {
  font-size: 0.98rem;
  line-height: 1.62;
  word-break: keep-all;
}

.crf-flavor {
  margin: 0;
  padding: 2px 12px;
  border-left: 2px solid var(--gothic-brass);
  font-style: italic;
  font-size: 0.88rem;
  line-height: 1.5;
  opacity: 0.78;
}

.crf-continue-btn {
  min-width: 170px;
}

/* A question of this seat's waits behind the reveal: the button calls for the click. */
.crf-continue-btn--waiting {
  animation: crf-waiting-pulse 1.6s ease-in-out infinite;
}
@keyframes crf-waiting-pulse {
  0%, 100% { box-shadow: 0 0 0 0 color-mix(in oklch, var(--usable) 70%, transparent); }
  50% { box-shadow: 0 0 0 7px color-mix(in oklch, var(--usable) 0%, transparent); }
}
@media (prefers-reduced-motion: reduce) {
  .crf-continue-btn--waiting {
    animation: none;
    box-shadow: 0 0 0 3px var(--usable);
  }
}

@keyframes crf-turn {
  from { transform: rotateY(-180deg); }
  to { transform: rotateY(0deg); }
}

@keyframes crf-lift {
  40% { transform: translateY(-10px) scale(1.07); }
}

@media (prefers-reduced-motion: reduce) {
  .crf-card-lift,
  .crf-card-turn {
    animation: none;
  }
}

@media (max-width: 1100px) {
  .crf-card-flip,
  .crf-card-flip .card.back,
  .crf-card-flip :deep(.card) {
    width: 200px !important;
  }
}
</style>
