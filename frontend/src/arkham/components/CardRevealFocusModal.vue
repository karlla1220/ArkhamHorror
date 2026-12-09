<script lang="ts" setup>
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { portraitImage } from '@/arkham/cardImages'
import MinimizedPill from '@/arkham/components/MinimizedPill.vue'
import { computed, ref, watch, type CSSProperties } from 'vue'
import { useI18n } from 'vue-i18n'
import CardView from '@/arkham/components/Card.vue'
import { imgsrc, replaceArkhamDbText } from '@/arkham/helpers'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { asCardCode, cardId, toCardContents, type Card } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import { TokenType } from '@/arkham/types/Token'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  playerId: string
  title: string
  card: Card
  cardStyle?: CSSProperties
  /** Who drew it, when the caller can tell (an enemy draw names them in its title). */
  drawerId?: string | null
}>()

const emit = defineEmits<{
  continue: []
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const minimized = ref(false)

const currentCardId = computed(() => cardId(props.card))

// Who drew it: named by the caller, or the treachery's own drawnBy in the state.
const drawer = computed(() => {
  const id =
    props.drawerId ??
    Object.values(props.game.treacheries ?? {}).find((tr) => tr.cardId === currentCardId.value)?.drawnBy ??
    null
  return id ? props.game.investigators[id] ?? null : null
})
const drawerName = computed(() => (drawer.value ? localizedInvestigatorName(drawer.value.name.title) : ''))
// "Revelation" alone does not say whose: put the name in front unless the title has it.
const eyebrow = computed(() =>
  drawerName.value && !props.title.includes(drawerName.value) ? `${drawerName.value} — ${props.title}` : props.title,
)
watch(currentCardId, () => {
  minimized.value = false
})

const rawCode = computed(() => asCardCode(props.card))
const cleanCode = computed(() => rawCode.value.replace(/^c/, ''))
const contents = computed(() => toCardContents(props.card))
const isFlipped = computed(() => Boolean(contents.value.isFlipped))

const dbCard = computed(
  () =>
    dbCards.getDbCard(isFlipped.value ? `${cleanCode.value}b` : cleanCode.value) ??
    dbCards.getDbCard(cleanCode.value) ??
    null,
)

const cardTitle = computed(() => {
  if (isFlipped.value && dbCard.value?.back_name) return dbCard.value.back_name
  if (dbCard.value?.name) return dbCard.value.name
  return lookupCardName(dbCards, rawCode.value, props.title)
})

const cardSubname = computed(() => dbCard.value?.subname ?? null)

const cardTypeLabel = computed(() => dbCard.value?.type_name ?? null)

const cardTraits = computed(() => {
  if (isFlipped.value && dbCard.value?.back_traits) return dbCard.value.back_traits
  return dbCard.value?.traits ?? dbCard.value?.real_traits ?? null
})

const cardTextHtml = computed<string | null>(() => {
  const raw =
    (isFlipped.value ? dbCard.value?.back_text : undefined) ??
    dbCard.value?.text ??
    dbCard.value?.real_text ??
    null
  if (!raw || !raw.trim()) return null
  return replaceArkhamDbText(raw).replace(/\n/g, '<br />')
})

const cardFlavor = computed<string | null>(() => {
  const raw =
    (isFlipped.value ? dbCard.value?.back_flavor : undefined) ??
    dbCard.value?.flavor ??
    null
  return raw && raw.trim() ? raw.trim() : null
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
    if (enemy.modifiedHealth !== null && enemy.modifiedHealth !== undefined) {
      const dmg = (enemy.tokens?.[TokenType.Damage] ?? 0) + (enemy.assignedDamage ?? 0)
      parts.push(
        t('hud.picker.enemyHealth', {
          current: Math.max(0, enemy.modifiedHealth - dmg),
          max: enemy.modifiedHealth,
        }),
      )
    }
    if (enemy.modifiedEvade !== null && enemy.modifiedEvade !== undefined) {
      parts.push(t('hud.picker.enemyEvade', { value: enemy.modifiedEvade }))
    }
    if ((enemy.healthDamage ?? 0) > 0 || (enemy.sanityDamage ?? 0) > 0) {
      parts.push(`${t('hud.investigatorHud.attackShort')} ♥${enemy.healthDamage ?? 0} 🧠${enemy.sanityDamage ?? 0}`)
    }
    return parts.length > 0 ? parts.join(' · ') : null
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
    ? imgsrc('backs/back_player.jpg')
    : imgsrc('backs/back_encounter.jpg'),
)

const isEnemyCard = computed(() => dbCard.value?.type_code === 'enemy')
const isTreacheryCard = computed(
  () => dbCard.value?.type_code === 'treachery' || dbCard.value?.subtype_code === 'weakness' || dbCard.value?.subtype_code === 'basicweakness',
)
</script>

<template>
  <!-- Minimized floating pill so the player can inspect the board before continuing -->
  <MinimizedPill
    v-if="minimized"
    :title="`${eyebrow} — ${cardTitle}`"
    :expand-label="t('hud.revealModal.restore')"
    z-index="var(--z-index-1000)"
    @expand="minimized = false"
  >
    <button type="button" @click="emit('continue')">{{ t('hud.revealModal.continue') }}</button>
  </MinimizedPill>

  <!-- Full 2-Column Digital Edition Card Reveal Stage -->
  <div
    v-else
    class="crf-backdrop"
    :class="{
      'crf-backdrop--enemy': isEnemyCard,
      'crf-backdrop--treachery': isTreacheryCard,
    }"
    role="dialog"
    aria-modal="true"
    :aria-label="`${title} — ${cardTitle}`"
  >
    <div class="crf-stage">
      <!-- Left: Full-Size Flipping Card (preserves CardView & card-flight view-transition) -->
      <div class="crf-card-pane">
        <div class="crf-card-flip" :style="cardStyle">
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

      <!-- Right: Gothic Parchment Rules Panel -->
      <div class="crf-parchment">
        <header class="crf-header">
          <div class="crf-header__eyebrow">
            <img v-if="drawer" :src="portraitImage(drawer.cardCode)" alt="" class="crf-header__portrait" />
            <span>{{ eyebrow }}</span>
          </div>
          <h2 class="crf-header__title">{{ cardTitle }}</h2>
          <div v-if="cardSubname" class="crf-header__subname">{{ cardSubname }}</div>
          <button
            type="button"
            class="crf-min-btn"
            :title="t('hud.revealModal.minimize')"
            :aria-label="t('hud.revealModal.minimize')"
            @click="minimized = true"
          >
            —
          </button>
        </header>

        <div class="crf-body">
          <div v-if="cardTypeLabel || cardTraits" class="crf-meta">
            <span v-if="cardTypeLabel" class="crf-meta__type">{{ cardTypeLabel }}</span>
            <span v-if="cardTypeLabel && cardTraits" class="crf-meta__dot" aria-hidden="true">·</span>
            <span v-if="cardTraits" class="crf-meta__traits">{{ cardTraits }}</span>
          </div>

          <div v-if="liveStatsLine" class="crf-stats-pill">
            {{ liveStatsLine }}
          </div>

          <div v-if="cardTextHtml" class="crf-rules" v-html="cardTextHtml" />

          <blockquote v-if="cardFlavor" class="crf-flavor">
            {{ cardFlavor }}
          </blockquote>
        </div>

        <!-- Use div (not footer element) to avoid base.css global fixed footer rule! -->
        <div class="crf-footer">
          <button type="button" class="crf-continue-btn" @click="emit('continue')">
            {{ t('hud.revealModal.continue') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.crf-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--z-index-1000);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  isolation: isolate;
  background: radial-gradient(
    ellipse 68% 66% at 50% 48%,
    rgba(26, 20, 42, 0.76) 0%,
    rgba(6, 9, 15, 0.93) 100%
  );
  animation: crf-fade-in 0.2s ease-out;
}

.crf-backdrop--enemy {
  background: radial-gradient(
    ellipse 68% 66% at 50% 48%,
    rgba(70, 18, 22, 0.76) 0%,
    rgba(7, 9, 15, 0.93) 100%
  );
}

.crf-backdrop--treachery {
  background: radial-gradient(
    ellipse 68% 66% at 50% 48%,
    rgba(54, 24, 72, 0.76) 0%,
    rgba(7, 9, 15, 0.93) 100%
  );
}

.crf-stage {
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 20px;
  max-width: min(860px, 94vw);
  width: 100%;
  max-height: 84vh;
}

.crf-card-pane {
  position: relative;
  isolation: isolate;
  flex: 0 0 280px;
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

.crf-backdrop--enemy .crf-card-pane::before {
  background: radial-gradient(
    closest-side,
    rgba(165, 34, 38, 0.36) 28%,
    rgba(0, 0, 0, 0.74) 62%,
    transparent 100%
  );
}

.crf-backdrop--treachery .crf-card-pane::before {
  background: radial-gradient(
    closest-side,
    rgba(132, 62, 184, 0.36) 28%,
    rgba(0, 0, 0, 0.74) 62%,
    transparent 100%
  );
}

.crf-card-flip {
  position: relative;
  z-index: 1;
  width: 280px;
  aspect-ratio: var(--card-aspect, 0.705);
  perspective: 1000px;
}

.crf-card-flip .card.back {
  width: 280px;
  border-radius: 14px;
  transform-style: preserve-3d;
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  will-change: transform, opacity;
  animation: crf-flip-back 0.3s linear forwards;
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
}

.crf-card-flip :deep(.card-container) {
  transform: rotateY(-180deg);
  transform-style: preserve-3d;
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  will-change: transform, opacity;
  animation: crf-flip-front 0.3s linear forwards;
}

.crf-card-flip :deep(.card) {
  width: 280px !important;
  min-width: 0 !important;
  border-radius: 14px;
  margin: 0;
  border: 2px solid rgba(214, 184, 122, 0.8);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
}

.crf-parchment {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 2px solid rgba(196, 169, 118, 0.85);
  background: linear-gradient(160deg, #efe7d6 0%, #dfd4bc 55%, #cfc1a3 100%);
  color: #1f1a14;
  box-shadow:
    0 10px 24px rgba(0, 0, 0, 0.58),
    inset 0 0 0 1px rgba(255, 250, 236, 0.45);
  contain: layout paint;
  overflow: hidden;
}

.crf-header {
  position: relative;
  padding: 14px 44px 12px 20px;
  text-align: center;
  border-bottom: 2px solid rgba(46, 36, 24, 0.42);
  background: linear-gradient(180deg, rgba(255, 252, 244, 0.62), rgba(198, 182, 150, 0.24));
  box-shadow: inset 0 -1px 0 rgba(255, 252, 242, 0.55);
}

.crf-header__eyebrow {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #6b4e24;
  margin-bottom: 2px;
}

.crf-header__portrait {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
  border: 1.5px solid #6b4e24;
}

.crf-header__title {
  margin: 0;
  font-family: Teutonic, Georgia, serif;
  font-size: 1.42rem;
  font-weight: 800;
  line-height: 1.2;
  color: #19130c;
}

.crf-header__subname {
  margin-top: 3px;
  font-size: 0.82rem;
  font-style: italic;
  color: #4f412e;
}

.crf-min-btn {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid rgba(46, 36, 24, 0.4);
  background: rgba(255, 250, 238, 0.72);
  color: #2b2116;
  font-weight: 800;
  cursor: pointer;
}

.crf-min-btn:hover {
  background: #fffdf5;
  border-color: #7c5820;
}

.crf-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.crf-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 0.84rem;
  color: #4c3d28;
}

.crf-meta__type {
  font-weight: 800;
  color: #362816;
}

.crf-meta__traits {
  font-style: italic;
  font-weight: 700;
}

.crf-stats-pill {
  align-self: center;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(92, 66, 28, 0.35);
  background: rgba(255, 251, 240, 0.72);
  color: #2c2013;
  font-size: 0.82rem;
  font-weight: 800;
}

.crf-rules {
  font-size: 0.92rem;
  line-height: 1.58;
  color: #1c1610;
  text-align: left;
  word-break: keep-all;
}

.crf-flavor {
  margin: 4px 0 0;
  padding: 6px 12px;
  border-left: 2px solid rgba(112, 84, 42, 0.45);
  font-family: Georgia, serif;
  font-style: italic;
  font-size: 0.84rem;
  line-height: 1.48;
  color: #4f4130;
  text-align: left;
}

.crf-footer {
  padding: 12px 20px 14px;
  border-top: 1px solid rgba(46, 36, 24, 0.24);
  background: rgba(206, 190, 158, 0.34);
  display: flex;
  justify-content: center;
}

.crf-continue-btn {
  min-width: 170px;
  padding: 9px 28px;
  border-radius: 6px;
  border: 1.5px solid rgba(214, 184, 122, 0.85);
  background: linear-gradient(180deg, #32394a 0%, #1d222e 100%);
  color: #f7ebd0;
  font-family: Georgia, serif;
  font-size: 0.96rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  cursor: pointer;
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.42),
    inset 0 0 0 1px rgba(243, 217, 153, 0.16);
  transition: transform 0.12s ease, border-color 0.14s ease, background 0.14s ease;
}

.crf-continue-btn:hover {
  border-color: #f7dfa0;
  background: linear-gradient(180deg, #3e475c 0%, #262c3b 100%);
  transform: translateY(-1px);
}

@keyframes crf-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes crf-flip-back {
  0% { opacity: 1; transform: rotateY(0deg); }
  49% { opacity: 1; }
  50% { opacity: 0; }
  100% { transform: rotateY(-180deg); opacity: 0; }
}

@keyframes crf-flip-front {
  0% { transform: rotateY(180deg); opacity: 0; }
  49% { opacity: 0; }
  50% { opacity: 1; }
  100% { opacity: 1; transform: rotateY(0deg); }
}

@media (prefers-reduced-motion: reduce) {
  .crf-backdrop,
  .crf-card-flip .card.back,
  .crf-card-flip :deep(.card-container) {
    animation: none;
  }
  .crf-card-flip .card.back {
    display: none;
  }
  .crf-card-flip :deep(.card-container) {
    transform: none;
    opacity: 1;
  }
}

@media (max-width: 760px) {
  .crf-stage {
    flex-direction: column;
    align-items: center;
    max-height: 90vh;
  }
  .crf-card-pane {
    flex: 0 0 auto;
  }
  .crf-card-flip,
  .crf-card-flip .card.back,
  .crf-card-flip :deep(.card) {
    width: 200px !important;
  }
  .crf-parchment {
    width: 100%;
  }
}
</style>
