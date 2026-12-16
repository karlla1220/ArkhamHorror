<script lang="ts" setup>
import FocusStage from '@/arkham/components/FocusStage.vue'
import { computed, inject, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cardArt, cardImage, portraitThumb, thumbOf } from '@/arkham/cardImages'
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
import { choicesOf } from '@/arkham/interpreter'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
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
const { hub } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()

const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

const damageSummary = computed(() => hub.value.damageAssignment)
const visible = computed(
  () => !uiLock.value && hub.value.surface === 'damageAssignment' && damageSummary.value !== null,
)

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

  for (const item of choicesOf(hub.value, 'soak')) {
    // A soak choice names an investigator or an asset and a damage or horror token.
    const target = item.targetRef
    if (!target) continue
    const key = `${target.kind === 'investigator' ? 'inv' : 'asset'}:${target.id}`
    let rec = map.get(key)
    if (!rec && target.kind === 'investigator') {
      const inv = props.game.investigators?.[target.id]
      rec = {
        key,
        kind: 'investigator',
        entityId: target.id,
        name: inv?.name?.title ? localizedInvestigatorName(inv.name.title) : target.id,
        image: inv ? portraitThumb(inv.cardCode, '', 130) : null,
        overlayId: inv ? cardArt(inv.cardCode) : undefined,
        currentDamage: (inv?.tokens?.Damage ?? 0) + (inv?.assignedHealthDamage ?? 0),
        maxHealth: inv?.health ?? null,
        currentHorror: (inv?.tokens?.Horror ?? 0) + (inv?.assignedSanityDamage ?? 0),
        maxSanity: inv?.sanity ?? null,
        damageChoiceIndex: null,
        horrorChoiceIndex: null,
        horrorAllChoiceIndex: null,
      }
    } else if (!rec) {
      const asset = props.game.assets?.[target.id]
      rec = {
        key,
        kind: 'asset',
        entityId: target.id,
        name: asset ? lookupCardName(dbCards, asset.cardCode, asset.cardCode) : target.id,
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
    }
    map.set(key, rec)
    if (item.auxiliary && rec.kind === 'investigator') {
      // AuxiliaryHorrorLabel = "assign all remaining horror here"; keep it apart from the +1 choice
      if (item.tokenType === 'HorrorToken') rec.horrorAllChoiceIndex = item.index
    } else {
      if (item.tokenType === 'DamageToken') rec.damageChoiceIndex = item.index
      if (item.tokenType === 'HorrorToken') rec.horrorChoiceIndex = item.index
    }
  }

  // Investigator card first, then soakable assets
  return Array.from(map.values()).sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === 'investigator' ? -1 : 1,
  )
})

const effectiveSourceRef = computed(() => hub.value.promptSourceRef)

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

const doneChoice = computed(() => (damageSummary.value ? hub.value.allChoices.find((c) => c.isSkipOrDone) ?? null : null))

function pick(index: number) {
  highlight.clearHover()
  emit('choose', index)
}
</script>

<template>
  <FocusStage
    v-if="visible && damageSummary"
    class="damage-soak-backdrop"
    variant="full"
    tone="threat"
    :z="960"
    :label="modalHeading"
    :title="modalHeading"
    :card-code="effectiveSourceRef?.cardCode ?? null"
    :game="game"
    :question="game.question?.[playerId]"
  >
    <!-- the whole card, not the scene card: the player needs its text to choose where damage goes -->
    <template v-if="sourceThumb" #card>
      <img
        :src="sourceThumb"
        :data-image-id="sourceOverlay"
        data-card-overlay-above="true"
        alt=""
        class="soak-source-card"
      />
    </template>
    <template #heading>
      <div class="soak-totals">
        <span v-if="damageSummary.damage > 0" class="soak-pill soak-pill--damage">
          <img :src="imgsrc('tokens/damage-token.png')" alt="" class="soak-pill__icon" />
          {{ t('hud.damage.remainingDamage', { count: damageSummary.damage }) }}
        </span>
        <span v-if="damageSummary.horror > 0" class="soak-pill soak-pill--horror">
          <img :src="imgsrc('tokens/horror-token.png')" alt="" class="soak-pill__icon" />
          {{ t('hud.damage.remainingHorror', { count: damageSummary.horror }) }}
        </span>
      </div>
    </template>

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
          :src="thumbOf(rec.image, 120)"
          :data-image-id="rec.overlayId"
          data-card-overlay-above="true"
          alt=""
          class="recipient-card__img"
          draggable="false"
        />
        <div class="recipient-card__name">{{ rec.name }}</div>

        <div class="recipient-card__meters">
          <span v-if="rec.maxHealth !== null" class="meter meter--health">
            <img :src="imgsrc('tokens/damage-token.png')" alt="" />
            {{ rec.currentDamage }} / {{ rec.maxHealth }}
          </span>
          <span v-if="rec.maxSanity !== null" class="meter meter--sanity">
            <img :src="imgsrc('tokens/horror-token.png')" alt="" />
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

    <template v-if="doneChoice" #actions>
      <div class="soak-footer">
        <button type="button" class="fs-primary" @click="pick(doneChoice.index)">
          {{ formatChoiceTitle(doneChoice, game, dbCards, t) }}
        </button>
      </div>
    </template>
  </FocusStage>
</template>

<style scoped>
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
  width: auto;
  height: 18px;
}

/* The damage token sets the height; the horror token keeps its scale (tokens.css). */
.soak-pill--horror .soak-pill__icon,
.meter--sanity img {
  height: calc(18px * var(--horror-token-height));
}

.soak-pill--damage {
  background: linear-gradient(180deg, #b52f2f, #7d1b1b);
  color: #fff6f4;
}

.soak-pill--horror {
  background: linear-gradient(180deg, #2d5aa8, #1c3a70);
  color: #f2f7ff;
}

.soak-hint {
  margin: 0;
  text-align: center;
  font-size: 0.82rem;
  color: var(--fs-panel-muted, var(--gothic-brass));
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
  border: 1px solid rgba(60, 32, 10, 0.6);
  /* Candle-lit paper, as every choice row (WideCardTile): the panel around it is dark. */
  background:
    var(--paper-candle-light),
    var(--paper-candle-dark),
    var(--paper-grain),
    var(--paper-stains),
    var(--paper-base);
  color: var(--paper-ink);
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

.meter {
  font: 400 1.05rem Arkham, Georgia, serif;
  font-variant-numeric: lining-nums tabular-nums;
}

.meter img {
  width: auto;
  height: 18px;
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

.soak-source-card {
  width: min(260px, 28vw);
  height: auto;
  border-radius: 10px;
  border: 2px solid var(--gothic-brass-strong);
}

/* Phone and fold: the attacker is kept short (above the list on a phone, beside it where
   there is room, FocusStage), and two recipients fit side by side: the assign buttons show
   without scrolling (a fold opened sideways had them under the fold of the list). */
@media (max-width: 1100px) {
  .recipient-card {
    width: 148px;
  }
  .soak-source-card {
    width: min(260px, 28vw, 22vh);
  }
  .assign-btn {
    min-height: 40px;
  }
}

</style>
