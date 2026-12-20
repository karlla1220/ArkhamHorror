<script lang="ts" setup>
/* Found and focused cards: the ones this question can choose stand first, the rest under them --
 * folded when all of them are more than one screen, so a whole deck's two books need no looking
 * for. What can be chosen is the question's own choices, so a reload gives the same screen; only
 * the fold is screen state. With nothing to choose, or an order to keep (`ordered`), the groups
 * stand as they came. */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Card from '@/arkham/ux/components/Card.vue'
import CardFilterBar from '@/arkham/ux/components/CardFilterBar.vue'
import { ONE_SCREEN, type CardFilter } from '@/arkham/composables/useCardFilter'
import { toCardContents, type Card as ArkhamCard } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'

type Group = { key: string; label: string; cards: ArkhamCard[]; extendIndex?: number }

const props = withDefaults(defineProps<{
  game: Game
  playerId: string
  groups: Group[]
  choosable: (card: ArkhamCard) => boolean
  filter: CardFilter
  ordered?: boolean
}>(), { ordered: false })
/** A pressed card: its choice (-1 for none), and the group it stands in. */
defineEmits<{ press: [index: number, card: ArkhamCard, group: ArkhamCard[]]; extend: [index: number] }>()

const { t } = useI18n()
const unfolded = ref(false)

const part = (keep: (card: ArkhamCard) => boolean) =>
  props.groups.map((g) => ({ ...g, cards: g.cards.filter(keep) }))
const rest = computed(() => (props.ordered ? [] : part((c) => !props.choosable(c)).filter((g) => g.cards.length > 0)))
const toChoose = computed(() => part(props.choosable).filter((g) => g.cards.length > 0))
const split = computed(() => rest.value.length > 0 && toChoose.value.length > 0)
const count = (groups: Group[]) => groups.reduce((n, g) => n + g.cards.length, 0)
const folds = computed(() => count(props.groups) > ONE_SCREEN)

const sections = computed(() => {
  // One group needs no name beside what its cards are; several keep theirs (덱에서, 버린 더미에서).
  const name = (what: string, g: Group) => (props.groups.length > 1 ? `${what} · ${g.label}` : what)
  if (!split.value) return [{ key: 'all', foldable: false, groups: shown(props.groups) }]
  return [
    {
      key: 'choose',
      foldable: false,
      groups: shown(props.groups.filter((g) => g.extendIndex !== undefined || g.cards.some(props.choosable))
        .map((g) => ({ ...g, label: g.extendIndex === undefined ? name(t('questionFilter.pickable'), g) : g.label, cards: g.cards.filter(props.choosable) }))),
    },
    {
      key: 'rest',
      foldable: folds.value,
      groups: rest.value.map((g) => ({ ...g, label: folds.value ? g.label : name(t('questionFilter.rest'), g) })),
    },
  ]
})
// The filter narrows only the cards to choose.
function shown(groups: Group[]): Group[] {
  return groups.map((g) => ({ ...g, cards: g.cards.filter((c) => !props.choosable(c) || props.filter.matches(toCardContents(c).cardCode)) }))
}
const noMatch = computed(() => props.filter.active && !toChoose.value.some((g) => g.cards.some((c) => props.filter.matches(toCardContents(c).cardCode))))
</script>

<template>
  <div class="searched-cards">
    <CardFilterBar v-if="filter.active" :filter="filter" />
    <p v-if="noMatch" class="no-match">{{ t('questionFilter.noResults') }}</p>
    <template v-for="section in sections" :key="section.key">
      <button v-if="section.foldable" type="button" class="rest-fold" :aria-expanded="unfolded" @click="unfolded = !unfolded">
        <span>{{ t('questionFilter.rest') }}<span class="group-chip__count">{{ count(section.groups) }}</span></span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <template v-if="!section.foldable || unfolded">
        <div v-for="group in section.groups" :key="group.key" class="group" :class="`group--${section.key}`">
          <h2 v-if="!section.foldable || section.groups.length > 1" class="group-chip">{{ group.label }}<span v-if="group.cards.length" class="group-chip__count">{{ group.cards.length }}</span></h2>
          <div v-if="group.extendIndex !== undefined" class="group-cards">
            <button type="button" class="extend-search" @click="$emit('extend', group.extendIndex)">{{ t('searchThisDeck') }}</button>
          </div>
          <div v-else class="group-cards">
            <div v-for="card in group.cards" :key="`${group.key}-${toCardContents(card).id}`" class="searched-card">
              <Card :card="card" :game="game" :playerId="playerId" :revealed="ordered" @choose="$emit('press', $event, card, group.cards)" />
            </div>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.group {
  display: flex;
  align-items: stretch;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  box-sizing: border-box;
}

/* A group's name as a small chip with its count, left above its cards: no box of its own,
   the cards stand on the screen as every card choice does (AGENTS.md, Screen rules). */
.group h2.group-chip {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 3px 10px;
  border: 1px solid rgba(233, 199, 123, 0.35);
  border-radius: 999px;
  background: rgba(233, 199, 123, 0.1);
  color: var(--title);
  font-family: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.3;
  text-transform: none;
}
.group-chip__count {
  font-variant-numeric: tabular-nums;
  color: rgba(234, 223, 198, 0.65);
  font-weight: 500;
}

.group .group-cards {
  /* Cards are chosen as cards (AGENTS.md, Screen rules): their faces in a grid, as the
     mulligan and the commit are, whole rows that wrap rather than a strip that scrolls. */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 10px;
  padding-top: 2px;
}

.searched-card {
  display: flex;
  min-width: 0;
}
/* The card fills its cell: the question's portrait rule (10.71vw, 42px on a phone) left a
   searched card too small to tell apart. Classes enough to outrank it wherever it stands. */
.searched-cards .group .group-cards .searched-card :deep(.card) {
  width: 100%;
  max-width: none;
  height: auto;
}
@media (max-width: 1100px) {
  .group .group-cards {
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  }
}

@media (max-width: 600px) {
  .group .group-cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
}

/* Placeholder group for a deck the search can be extended into */
.extend-search {
  flex: 1;
  min-height: 64px;
  padding: 10px 14px;
  border: 1px dashed rgba(214, 205, 174, 0.4);
  border-radius: 8px;
  background: rgba(214, 205, 174, 0.06);
  color: var(--title);
  font-weight: bold;
  letter-spacing: 0.03em;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.extend-search:hover {
  background: rgba(214, 205, 174, 0.14);
  border-color: rgba(214, 205, 174, 0.7);
}

.no-match {
  margin: 0;
  color: rgba(234, 223, 198, 0.65);
}

/* The cards that cannot be chosen, folded: a row of its own, never the choice rows' parchment. */
.rest-fold {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 46px;
  margin: 0;
  padding: 0 14px;
  border: 1px solid rgba(233, 199, 123, 0.35);
  border-radius: 8px;
  background: rgba(10, 12, 18, 0.6);
  color: var(--title);
  font: 600 0.9rem 'Noto Sans', sans-serif;
  cursor: pointer;
}
.rest-fold .group-chip__count {
  margin-left: 6px;
}
.rest-fold svg {
  width: 20px;
  height: 20px;
}
.rest-fold[aria-expanded='true'] svg {
  rotate: 180deg;
}
</style>
