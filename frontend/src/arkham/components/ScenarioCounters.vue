<script lang="ts" setup>
/* The scenario's own numbers: depth, civilians slain, strength of the abyss, signs of the gods,
 * Cthulhu's rage, distortion, and the targets, scrap, switches, darkness and spiritual
 * disturbance on the scenario card. Each is the scenario's set icon in gold (this scenario's
 * number), a short name, which tells two apart (Written in Rock has scrap and switches at once),
 * and the number. Drawn in the top bar's totals (ScenarioTopBar) and on the reference card
 * (Scenario.vue); the root is display: contents, so the pills sit in their host's layout.
 * Strength of the abyss shows at 0, the rest once they count something; Laid to Rest's horror
 * on the card is its spiritual disturbance. */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { imgsrc } from '@/arkham/helpers'
import { scenarioSetIconPath } from '@/arkham/scenarioSetIcon'
import type { Scenario } from '@/arkham/types/Scenario'
import { TokenType } from '@/arkham/types/Token'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{ scenario: Scenario }>()

const { t } = useI18n()
const dbCards = useDbCardStore()

const counters = computed(() => {
  const { counts, tokens } = props.scenario
  const rows: [string, number | undefined, boolean][] = [
    ['CurrentDepth', counts.CurrentDepth, false],
    ['CiviliansSlain', counts.CiviliansSlain, false],
    ['StrengthOfTheAbyss', counts.StrengthOfTheAbyss, true],
    ['SignOfTheGods', counts.SignOfTheGods, false],
    ['CthulhuRage', counts.CthulhuRage, false],
    ['Distortion', counts.Distortion, false],
    ['Target', tokens[TokenType.Target], false],
    ['Scrap', tokens[TokenType.Scrap], false],
    ['Switch', tokens[TokenType.Switch], false],
    ['DarknessLevel', tokens[TokenType.DarknessLevel], false],
    ['SpiritualDisturbance', props.scenario.id === 'c90054' ? tokens[TokenType.Horror] : undefined, false],
  ]
  return rows
    .filter(([, n, atZero]) => (atZero ? n !== undefined : Boolean(n)))
    .map(([key, n]) => ({ key, n: n ?? 0, label: t(`hud.scenarioBar.counter.${key}`) }))
})

// The set icon as a mask; a set without one leaves the mask empty and the name carries it.
const iconStyle = computed(() => {
  const code = (props.scenario.reference || props.scenario.id).replace(/^c/, '')
  const path = scenarioSetIconPath(dbCards.getDbCard(code)?.encounter_code)
  if (!path) return null
  const url = `url(${imgsrc(path)})`
  return { maskImage: url, WebkitMaskImage: url }
})
</script>

<template>
  <span class="scenario-counters">
    <span v-for="c in counters" :key="c.key" class="scenario-counter" :title="c.label">
      <span v-if="iconStyle" class="scenario-counter__icon" :style="iconStyle" aria-hidden="true" />
      <small class="scenario-counter__name">{{ c.label }}</small>
      <b class="scenario-counter__num">{{ c.n }}</b>
    </span>
  </span>
</template>

<style scoped>
.scenario-counters {
  display: contents;
}
.scenario-counter {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #f6ead0;
  text-shadow: 0 1px 3px #000;
  white-space: nowrap;
}
.scenario-counter__icon {
  flex: none;
  width: 18px;
  height: 20px;
  background: linear-gradient(180deg, #f1d79a, #b08a48);
  -webkit-mask: center / contain no-repeat;
  mask: center / contain no-repeat;
}
.scenario-counter__name {
  font-size: 0.72rem;
  font-weight: 600;
  color: rgba(246, 234, 208, 0.72);
}
/* The number in the totals' face. */
.scenario-counter__num {
  font-family: "BonMyeongjo", serif;
  font-size: 1rem;
}
</style>
