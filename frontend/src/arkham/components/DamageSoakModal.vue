<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, watch, watchEffect, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cardArt, cardImage, portraitImage } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { imgsrc } from '@/arkham/helpers'
import {
  formatChoiceTitle,
  lookupCardName,
  resolveEntityDisplayName,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { MessageType } from '@/arkham/types/Message'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const { hub, registerRenderedIndices, unregisterRenderedSurface } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()

const minimized = ref(false)
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

const damageSummary = computed(() => hub.value.damageAssignment)
const visible = computed(
  () => !uiLock.value && hub.value.activeFocusSurface === 'damageAssignment' && damageSummary.value !== null,
)

watchEffect(() => {
  if (!visible.value || !damageSummary.value) {
    registerRenderedIndices('damageSoakModal', [])
    return
  }
  const indices = damageSummary.value.choices.map((c) => c.index)
  if (damageSummary.value.doneChoice) indices.push(damageSummary.value.doneChoice.index)
  registerRenderedIndices('damageSoakModal', indices)
})

onBeforeUnmount(() => unregisterRenderedSurface('damageSoakModal'))

watch(visible, (next) => {
  if (!next) minimized.value = false
})

interface SoakRecipient {
  key: string
  kind: 'investigator' | 'asset'
  entityId: string
  name: string
  image: string | null
  overlayId: string | undefined
  currentDamage: number
  maxHealth: number | null
  currentHorror: number
  maxSanity: number | null
  damageChoiceIndex: number | null
  horrorChoiceIndex: number | null
  horrorAllChoiceIndex: number | null
}

const recipients = computed<SoakRecipient[]>(() => {
  const summary = damageSummary.value
  if (!summary) return []

  const map = new Map<string, SoakRecipient>()

  for (const item of summary.choices) {
    if (
      item.message.tag !== MessageType.COMPONENT_LABEL &&
      item.message.tag !== MessageType.AUXILIARY_COMPONENT_LABEL
    ) {
      continue
    }
    const comp = item.message.component
    if (comp.tag === 'InvestigatorComponent') {
      const inv = props.game.investigators?.[comp.investigatorId]
      const key = `inv:${comp.investigatorId}`
      let rec = map.get(key)
      if (!rec) {
        rec = {
          key,
          kind: 'investigator',
          entityId: comp.investigatorId,
          name: inv?.name?.title ? localizedInvestigatorName(inv.name.title) : comp.investigatorId,
          image: inv ? portraitImage(inv.cardCode) : null,
          overlayId: inv ? cardArt(inv.cardCode) : undefined,
          currentDamage: (inv?.tokens?.Damage ?? 0) + (inv?.assignedHealthDamage ?? 0),
          maxHealth: inv?.health ?? null,
          currentHorror: (inv?.tokens?.Horror ?? 0) + (inv?.assignedSanityDamage ?? 0),
          maxSanity: inv?.sanity ?? null,
          damageChoiceIndex: null,
          horrorChoiceIndex: null,
          horrorAllChoiceIndex: null,
        }
        map.set(key, rec)
      }
      if (item.message.tag === MessageType.AUXILIARY_COMPONENT_LABEL) {
        // AuxiliaryHorrorLabel = "assign all remaining horror here"; keep it apart from the +1 choice
        if (comp.tokenType === 'HorrorToken') rec.horrorAllChoiceIndex = item.index
      } else {
        if (comp.tokenType === 'DamageToken') rec.damageChoiceIndex = item.index
        if (comp.tokenType === 'HorrorToken') rec.horrorChoiceIndex = item.index
      }
    } else if (comp.tag === 'AssetComponent') {
      const asset = props.game.assets?.[comp.assetId]
      const key = `asset:${comp.assetId}`
      let rec = map.get(key)
      if (!rec) {
        rec = {
          key,
          kind: 'asset',
          entityId: comp.assetId,
          name: asset ? lookupCardName(dbCards, asset.cardCode, asset.cardCode) : comp.assetId,
          image: asset ? cardImage(asset.cardCode) : null,
          overlayId: asset ? cardArt(asset.cardCode) : undefined,
          currentDamage: (asset?.tokens?.Damage ?? 0) + (asset?.assignedHealthDamage ?? 0),
          maxHealth: asset ? (asset.modifiedHealth ?? asset.health) : null,
          currentHorror: (asset?.tokens?.Horror ?? 0) + (asset?.assignedSanityDamage ?? 0),
          maxSanity: asset ? (asset.modifiedSanity ?? asset.sanity) : null,
          damageChoiceIndex: null,
          horrorChoiceIndex: null,
          horrorAllChoiceIndex: null,
        }
        map.set(key, rec)
      }
      if (comp.tokenType === 'DamageToken') rec.damageChoiceIndex = item.index
      if (comp.tokenType === 'HorrorToken') rec.horrorChoiceIndex = item.index
    }
  }

  // Investigator card first, then soakable assets
  return Array.from(map.values()).sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === 'investigator' ? -1 : 1,
  )
})

const effectiveSourceRef = computed(() => {
  if (hub.value.promptSourceRef && hub.value.promptSourceRef.kind !== 'unknown') {
    return hub.value.promptSourceRef
  }
  const attackingEnemyId = props.game.enemyAttackTargets?.[0]?.enemy
  if (attackingEnemyId && props.game.enemies?.[attackingEnemyId]) {
    const enemy = props.game.enemies[attackingEnemyId]
    return {
      kind: 'enemy' as const,
      id: enemy.id,
      cardCode: enemy.cardCode,
      cardId: enemy.cardId,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: enemy.engagedInvestigators ?? [],
      inPlay: true,
      inHand: false,
      isGhost: false,
    }
  }
  return hub.value.promptSourceRef
})

const sourceName = computed(() =>
  resolveEntityDisplayName(props.game, dbCards, effectiveSourceRef.value, t),
)
const sourceThumb = computed(() =>
  resolveEntityThumbnailUrl(props.game, effectiveSourceRef.value),
)
const sourceOverlay = computed(() =>
  resolveEntityOverlayImageId(props.game, effectiveSourceRef.value),
)

const modalHeading = computed(() => {
  if (sourceName.value) {
    return t('hud.damage.titleWithSource', { source: sourceName.value })
  }
  return t('hud.damage.defaultTitle')
})

const doneChoice = computed(() => damageSummary.value?.doneChoice ?? null)

function pick(index: number) {
  highlight.clearHover()
  emit('choose', index)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible && minimized" class="damage-soak-minimized" data-game-actionable="true">
      <span>{{ modalHeading }}</span>
      <button type="button" class="restore-btn" @click="minimized = false">
        {{ t('hud.damage.expand') }}
      </button>
    </div>

    <div v-else-if="visible && damageSummary" class="damage-soak-backdrop">
    <div class="damage-soak-modal" data-game-actionable="true">
      <header class="soak-header">
        <div class="soak-header-main">
          <img
            v-if="sourceThumb"
            :src="sourceThumb"
            :data-image-id="sourceOverlay"
            data-card-overlay-above="true"
            alt=""
            class="soak-source-thumb"
          />
          <div class="soak-header-text">
            <h2 class="soak-title">{{ modalHeading }}</h2>
            <div class="soak-totals">
              <span v-if="damageSummary.damage > 0" class="soak-pill soak-pill--damage">
                <img :src="imgsrc('damage.png')" alt="" class="soak-pill__icon" />
                {{ t('hud.damage.remainingDamage', { count: damageSummary.damage }) }}
              </span>
              <span v-if="damageSummary.horror > 0" class="soak-pill soak-pill--horror">
                <img :src="imgsrc('horror.png')" alt="" class="soak-pill__icon" />
                {{ t('hud.damage.remainingHorror', { count: damageSummary.horror }) }}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          class="soak-minimize-btn"
          :title="t('hud.damage.minimize')"
          @click="minimized = true"
        >
          —
        </button>
      </header>

      <p class="soak-hint">
        {{ t('hud.damage.hint') }}
      </p>

      <div class="soak-recipients">
        <div
          v-for="rec in recipients"
          :key="rec.key"
          class="recipient-card"
          :class="`recipient-card--${rec.kind}`"
          @mouseenter="highlight.setHoverIds([rec.entityId])"
          @mouseleave="highlight.clearHover()"
        >
          <div class="recipient-card__role">
            {{ rec.kind === 'investigator' ? t('hud.damage.kindInvestigator') : t('hud.damage.kindAsset') }}
          </div>
          <img
            v-if="rec.image"
            :src="rec.image"
            :data-image-id="rec.overlayId"
            data-card-overlay-above="true"
            alt=""
            class="recipient-card__img"
            draggable="false"
          />
          <div class="recipient-card__name">{{ rec.name }}</div>

          <div class="recipient-card__meters">
            <span v-if="rec.maxHealth !== null" class="meter meter--health">
              <img :src="imgsrc('damage.png')" alt="" />
              {{ rec.currentDamage }} / {{ rec.maxHealth }}
            </span>
            <span v-if="rec.maxSanity !== null" class="meter meter--sanity">
              <img :src="imgsrc('horror.png')" alt="" />
              {{ rec.currentHorror }} / {{ rec.maxSanity }}
            </span>
          </div>

          <div class="recipient-card__actions">
            <button
              v-if="rec.damageChoiceIndex !== null"
              type="button"
              class="assign-btn assign-btn--damage"
              @click="pick(rec.damageChoiceIndex)"
            >
              + {{ t('hud.damage.addDamage') }}
            </button>
            <button
              v-if="rec.horrorChoiceIndex !== null"
              type="button"
              class="assign-btn assign-btn--horror"
              @click="pick(rec.horrorChoiceIndex)"
            >
              + {{ t('hud.damage.addHorror') }}
            </button>
            <button
              v-if="rec.horrorAllChoiceIndex !== null"
              type="button"
              class="assign-btn assign-btn--horror"
              @click="pick(rec.horrorAllChoiceIndex)"
            >
              {{ t('resourcesAria.assignAllHorror') }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="doneChoice" class="soak-footer">
        <button type="button" class="confirm-btn" @click="pick(doneChoice.index)">
          {{ formatChoiceTitle(doneChoice, game, dbCards, t) }}
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<style scoped>
.damage-soak-minimized {
  position: fixed;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 965;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 20px;
  border: 1px solid rgba(235, 110, 96, 0.8);
  background: rgba(52, 16, 18, 0.94);
  color: #ffe9e2;
  font-size: 0.82rem;
  font-weight: 700;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
}

.restore-btn {
  padding: 3px 10px;
  border-radius: 12px;
  border: 1px solid rgba(255, 200, 180, 0.65);
  background: rgba(120, 32, 32, 0.9);
  color: #fff;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}

.damage-soak-backdrop {
  position: fixed;
  inset: 0;
  z-index: 960;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 58px 24px 80px;
}

.damage-soak-modal {
  pointer-events: auto;
  max-width: 760px;
  width: 100%;
  max-height: 80vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 22px;
  border-radius: 10px;
  border: 2px solid var(--gothic-brass-strong, rgba(214, 184, 122, 0.86));
  background: radial-gradient(circle at 50% 18%, rgba(86, 20, 24, 0.96), rgba(16, 10, 15, 0.98));
  color: #f8eedc;
  box-shadow: var(--gothic-frame-shadow, 0 20px 50px rgba(0, 0, 0, 0.82));
}

.soak-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(214, 178, 112, 0.35);
}

.soak-header-main {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.soak-source-thumb {
  width: 44px;
  height: 58px;
  object-fit: cover;
  border-radius: 5px;
  border: 1px solid rgba(235, 110, 96, 0.7);
}

.soak-header-text {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.soak-title {
  margin: 0;
  font-family: var(--gothic-serif, Georgia, serif);
  font-size: 1.18rem;
  font-weight: 800;
  color: var(--gothic-gold-bright, #fff2cc);
}

.soak-totals {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.soak-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 14px;
  font-size: 0.78rem;
  font-weight: 800;
}

.soak-pill__icon {
  width: 15px;
  height: 15px;
}

.soak-pill--damage {
  background: rgba(188, 42, 42, 0.45);
  border: 1px solid rgba(242, 112, 112, 0.75);
  color: #ffe3e0;
}

.soak-pill--horror {
  background: rgba(46, 84, 158, 0.45);
  border: 1px solid rgba(126, 172, 245, 0.75);
  color: #e3efff;
}

.soak-minimize-btn {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid rgba(214, 178, 112, 0.5);
  background: rgba(24, 18, 20, 0.75);
  color: #f3e6c8;
  font-weight: 800;
  cursor: pointer;
}

.soak-hint {
  margin: 0;
  text-align: center;
  font-size: 0.82rem;
  color: rgba(246, 234, 212, 0.85);
}

.soak-recipients {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.recipient-card {
  width: 158px;
  padding: 10px;
  border-radius: 8px;
  border: 1px solid rgba(214, 178, 112, 0.65);
  background: linear-gradient(160deg, #efe7d4 0%, #ddd1b6 100%);
  color: #1e1811;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
}

.recipient-card__role {
  font-size: 0.66rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #5b4a33;
}

.recipient-card__img {
  width: 84px;
  height: 108px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid rgba(46, 36, 24, 0.45);
}

.recipient-card__name {
  font-size: 0.82rem;
  font-weight: 800;
  text-align: center;
  line-height: 1.2;
}

.recipient-card__meters {
  display: flex;
  gap: 8px;
  font-size: 0.76rem;
  font-weight: 800;
}

.meter {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.meter img {
  width: 14px;
  height: 14px;
}

.meter--health {
  color: #8f1d1d;
}

.meter--sanity {
  color: #1e4280;
}

.recipient-card__actions {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 2px;
}

.assign-btn {
  width: 100%;
  padding: 6px 8px;
  border-radius: 5px;
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
  border: 1px solid transparent;
  transition: transform 0.12s ease, filter 0.12s ease;
}

.assign-btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.1);
}

.assign-btn--damage {
  background: linear-gradient(180deg, #b52f2f, #7d1b1b);
  border-color: rgba(255, 178, 178, 0.55);
  color: #fff6f4;
}

.assign-btn--horror {
  background: linear-gradient(180deg, #2d5aa8, #1c3a70);
  border-color: rgba(176, 206, 255, 0.55);
  color: #f2f7ff;
}

.soak-footer {
  display: flex;
  justify-content: center;
  padding-top: 6px;
  border-top: 1px solid rgba(214, 178, 112, 0.25);
}

.confirm-btn {
  padding: 9px 28px;
  border-radius: 6px;
  border: 1px solid rgba(243, 217, 153, 0.85);
  background: linear-gradient(180deg, #3a4658, #222a36);
  color: #fff3d6;
  font-size: 0.88rem;
  font-weight: 800;
  cursor: pointer;
}

.confirm-btn:hover {
  border-color: #fff2cc;
  background: linear-gradient(180deg, #4b5a70, #2c3747);
}
</style>
