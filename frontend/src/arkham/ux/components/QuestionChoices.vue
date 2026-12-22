<script lang="ts" setup>
import { inject } from 'vue'
import AbilityButton from '@/arkham/ux/components/AbilityButton.vue'
import { cardImage } from '@/arkham/cardImages'
import { ghostCardCode } from '@/arkham/ghostAbility'
import FormattedEntry from '@/arkham/ux/components/FormattedEntry.vue'
import { MessageType, Message } from '@/arkham/types/Message';
import { formatContent } from '@/arkham/helpers';
import { handleEmbeddedI18n } from '@/arkham/i18n';
import { connectionImage, costSkill, formatCost, labelSkill } from '@/arkham/cost';
import { useI18n } from 'vue-i18n';
import type { Game } from '@/arkham/types/Game';

// The choice window's foot (ChoiceModal), when these stand in one: Done goes there.
const choiceFoot = inject<string | null>('choiceFoot', null)
defineProps<{
  game: Game
  choices: [Message, number][]
}>()

const emit = defineEmits<{
  (e: 'choose', value: number): void
}>()

const choose = (idx: number) => emit('choose', idx)

const { t } = useI18n()
const label = function(body: string) {
  return formatContent(handleEmbeddedI18n(body, t))
}

// A cost that tests a skill wears that skill's color, so the choice reads as
// the test it is before the text is read.
const skillCostClass = (cost: Parameters<typeof formatCost>[0]) => {
  const skill = costSkill(cost)
  return skill ? ['skill-cost', `skill-cost-${skill}`] : []
}

const skillLabelClass = (body: string) => {
  const skill = labelSkill(body)
  return skill ? ['skill-cost', `skill-cost-${skill}`] : []
}

const drownedCityTaskCards: Record<string, string> = {
  noPlaceLikeHome: '11753a',
  walkInFaith: '11754a',
  toeTheLine: '11755a',
  goodMoney: '11756a',
  proveYourWorth: '11757a',
  doNoHarm: '11758a',
  dreamsOfDestruction: '11759a',
  plumbTheDepths: '11760a',
}

const drownedCityTaskNames: Record<string, string> = {
  'No Place Like Home': 'noPlaceLikeHome',
  'Walk in Faith': 'walkInFaith',
  'Toe the Line': 'toeTheLine',
  'Good Money': 'goodMoney',
  'Prove Your Worth': 'proveYourWorth',
  'Do No Harm': 'doNoHarm',
  'Dreams of Destruction': 'dreamsOfDestruction',
  'Plumb the Depths': 'plumbTheDepths',
}

const drownedCityTaskKey = (body: string) => {
  const raw = body.trim()
  const i18nKey = raw.replace(/^\$/, '')
  const prefix = 'theDrownedCity.anOfferYouCantRefuse.label.'
  if (i18nKey.startsWith(prefix)) {
    const key = i18nKey.slice(prefix.length)
    return key in drownedCityTaskCards ? key : null
  }
  if (raw in drownedCityTaskCards) return raw

  const localized = handleEmbeddedI18n(body, t)
  return drownedCityTaskNames[localized] ?? null
}

const drownedCityTaskCardCode = (body: string) => {
  const key = drownedCityTaskKey(body)
  return key ? drownedCityTaskCards[key] : undefined
}

const drownedCityTaskRecommendation = (body: string) => {
  const key = drownedCityTaskKey(body)
  return key ? label(`$theDrownedCity.anOfferYouCantRefuse.recommended.${key}`) : null
}
</script>
<template>
  <div class='question-choices'>
    <template v-for="[choice, index] in choices" :key="index">
      <template v-if="choice.tag === MessageType.ABILITY_LABEL">
        <div v-if="ghostCardCode(game, choice)" class="ghost-ability">
          <img class="card ghost-card" :src="cardImage(ghostCardCode(game, choice)!)" />
          <AbilityButton
            :ability="choice"
            :game="game"
            @click="choose(index)"
            />
        </div>
        <AbilityButton
          v-else
          :ability="choice"
          :game="game"
          @click="choose(index)"
          />
      </template>
      <template v-else-if="choice.tag === MessageType.TARGET_LABEL">
        <button @click="choose(index)">{{ t('continue') }}</button>
      </template>
      <button
        v-else-if="choice.tag === MessageType.CONNECTION_LABEL"
        class="connection-choice"
        :aria-label="choice.connection"
        @click="choose(index)"
      >
        <img :src="connectionImage(choice.connection)" alt="" />
      </button>
      <template v-else-if="choice.tag === MessageType.TOOLTIP_LABEL">
        <button :class="skillLabelClass(choice.label)" @click="choose(index)" v-tooltip="choice.tooltip">{{ t(choice.label) }}</button>
      </template>
      <div v-else-if="choice.tag === MessageType.LABEL" class="message-label">
        <button v-if="choice.label == 'Choose {skull}'" @click="choose(index)">
          {{ $t('gameUi.choose') }} <i class="iconSkull"></i>
        </button>
        <button v-else-if="choice.label == 'Choose {cultist}'" @click="choose(index)">
          {{ $t('gameUi.choose') }} <i class="iconCultist"></i>
        </button>
        <button v-else-if="choice.label == 'Choose {tablet}'" @click="choose(index)">
          {{ $t('gameUi.choose') }} <i class="iconTablet"></i>
        </button>
        <button v-else-if="choice.label == 'Choose {elderThing}'" @click="choose(index)">
          {{ $t('gameUi.choose') }} <i class="iconElderThing"></i>
        </button>
        <button
          v-else-if="drownedCityTaskCardCode(choice.label)"
          @click="choose(index)"
          class="task-choice"
        >
          <span class="choice-content">
            <span class="choice-label" v-html="label(choice.label)"></span>
            <span
              v-if="drownedCityTaskRecommendation(choice.label)"
              class="choice-subtext"
              v-html="drownedCityTaskRecommendation(choice.label)"
            ></span>
          </span>
        </button>
        <button v-else :class="skillLabelClass(choice.label)" @click="choose(index)" v-html="label(choice.label)"></button>
      </div>
      <div v-else-if="choice.tag === MessageType.COST_LABEL" class="message-label">
        <button
          :class="skillCostClass(choice.cost)"
          @click="choose(index)"
          v-html="label(formatCost(choice.cost, t))"
        ></button>
      </div>
      <div
        v-else-if="choice.tag === MessageType.INVALID_LABEL"
        class="message-label"
      >
        <button
          v-if="drownedCityTaskCardCode(choice.label)"
          class="task-choice"
          disabled
        >
          <span class="choice-content">
            <span class="choice-label" v-html="label(choice.label)"></span>
            <span
              v-if="drownedCityTaskRecommendation(choice.label)"
              class="choice-subtext"
              v-html="drownedCityTaskRecommendation(choice.label)"
            ></span>
          </span>
        </button>
        <button v-else :class="skillLabelClass(choice.label)" v-html="label(choice.label)" disabled></button>
      </div>
      <div v-else-if="choice.tag === MessageType.INFO" class="message-label">
        <FormattedEntry v-for="(entry, entryIndex) in choice.flavor.body" :key="entryIndex" :entry="entry" />
      </div>
      <div v-else-if="choice.tag === MessageType.START_SKILL_TEST_BUTTON" class="message-label">
        <button @click="choose(index)">{{ $t('hud.skillTest.drawToken') }}</button>
      </div>
      <div v-else-if="choice.tag === MessageType.SKILL_TEST_APPLY_RESULTS_BUTTON" class="message-label">
        <button @click="choose(index)">{{ $t('hud.skillTest.continue') }}</button>
      </div>
      <Teleport v-else-if="choice.tag === MessageType.DONE" defer :to="choiceFoot ?? 'body'" :disabled="!choiceFoot">
        <div class="message-label">
          <button @click="choose(index)" v-html="label(choice.label)"></button>
        </div>
      </Teleport>

      <a
        v-if="choice.tag === MessageType.SKILL_LABEL"
        class="button"
        @click="choose(index)"
      >
        {{ $t('gameUi.use') }} <i :class="`icon${choice.skillType}`"></i>
      </a>

      <a
        v-if="choice.tag === MessageType.SKILL_LABEL_WITH_LABEL"
        class="button"
        @click="choose(index)"
      >
        {{ $t('gameUi.use') }} <i :class="`icon${choice.skillType}`"></i>: {{ t(choice.label) }}
      </a>
    </template>
  </div>
</template>

<style scoped>
.ghost-ability {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;

  .ghost-card {
    width: var(--card-width);
    border-radius: 6px;
    opacity: 0.8;
    filter: saturate(0.7);
  }
}

a.button {
  display: block;
  background-color: var(--neutral-dark);
  color: white;
  border: 1px solid #666;
  cursor: pointer;
  align-content: center;
  align-items: center;
  line-height: 1.2em;

  &:has(i.iconSkillCombat) { --skill-button: var(--combat-dark); }
  &:has(i.iconSkillAgility) { --skill-button: var(--agility-dark); }
  &:has(i.iconSkillWillpower) { --skill-button: var(--willpower-dark); }
  &:has(i.iconSkillIntellect) { --skill-button: var(--intellect-dark); }

  &:has(i[class^="iconSkill"]) {
    background-color: var(--skill-button);

    &:hover {
      background-color: var(--skill-button);
      filter: brightness(0.7);
    }
  }
}

a.button:hover {
  background-color: #111;
}

a.button:active {
  background-color: #666;
  border-color: #111;
}

button, a.button {
  background-color: var(--button-2);
  border-radius: 0.6em;
  border: 0;
  color: #DDD;
  font-size: 1.2em;
  font-weight: bold;
  font-family: "Noto Sans", sans-serif;
  padding: 10px;
  text-align: start; /* never justified: Korean spaced out its letters (AGENTS.md, Screen rules: type) */
  word-break: keep-all;
  transition: all 0.3s ease-in;
  white-space: break-spaces;
  width: 100%;
  text-transform: uppercase;
  display: flex;

  &:deep(strong) {
    display: contents;
    color: #FFF;
  }

  &[disabled] {
    cursor: not-allowed;
    background-color: #999 !important;
  }

  &::before {
    font-family: "ArkhamIcons";
    content: "\E91A";
    margin-right: 10px;
    flex: 0 0 auto;
  }

  &.task-choice {
    align-items: flex-start;
    text-align: left;
  }
}

.choice-content,
.choice-label {
  display: block;
}

.choice-content {
  flex: 1 1 auto;
}

.choice-subtext {
  color: #cfc6d8;
  display: block;
  font-size: 0.72em;
  font-weight: 600;
  line-height: 1.25;
  margin-top: 4px;
  text-transform: none;
}

.choice-subtext :deep(.guardian-icon)::before,
.choice-subtext :deep(.seeker-icon)::before,
.choice-subtext :deep(.rogue-icon)::before,
.choice-subtext :deep(.mystic-icon)::before,
.choice-subtext :deep(.survivor-icon)::before {
  display: inline-block;
  font-family: "Arkham";
  font-size: 1.1em;
  font-weight: normal;
  text-transform: none;
}

.choice-subtext :deep(.guardian-icon)::before { content: "\0051"; }
.choice-subtext :deep(.seeker-icon)::before { content: "\0045"; }
.choice-subtext :deep(.rogue-icon)::before { content: "\0054"; }
.choice-subtext :deep(.mystic-icon)::before { content: "\0057"; }
.choice-subtext :deep(.survivor-icon)::before { content: "\0052"; }

button.skill-cost {
  background-color: var(--skill-cost);

  &:hover {
    background-color: var(--skill-cost);
    filter: brightness(0.7);
  }
}

button.skill-cost-willpower { --skill-cost: var(--willpower-dark); }
button.skill-cost-intellect { --skill-cost: var(--intellect-dark); }
button.skill-cost-combat { --skill-cost: var(--combat-dark); }
button.skill-cost-agility { --skill-cost: var(--agility-dark); }

  button:hover, a.button:hover {
  background-color: #311b3e;

  &[disabled] {
    background-color: #999 !important;
  }
}

i {
  font-family: 'Arkham';
  font-style: normal;
  font-weight: normal;
  font-variant: normal;
  text-transform: none;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  position: relative;
}

i.iconSkull:before {
  content: "\004E";
}

i.iconCultist:before {
  content: "\0042";
}

i.iconTablet:before {
  content: "\0056";
}

i.iconElderThing:before {
  content: "\0043";
}

i.iconSkillWillpower:before {
  content: "\0041";
  font-size: 1.3em;
}

i.iconSkillIntellect:before {
  content: "\0046";
  font-size: 1.3em;
}

i.iconSkillCombat:before {
  content: "\0044";
  font-size: 1.3em;
}

i.iconSkillAgility:before {
  content: "\0053";
  font-size: 1.3em;
}

.question-choices > .connection-choice {
  align-items: center;
  background-color: var(--select-dark-30) !important;
  border: 1px solid rgb(255 255 255 / 14%);
  border-radius: 50% !important;
  box-shadow: 0 4px 12px rgb(0 0 0 / 22%);
  display: flex !important;
  flex: 0 0 5rem;
  height: 5rem;
  justify-content: center;
  min-height: 0;
  padding: 0 !important;
  transition: background-color 35ms linear, border-color 35ms linear, box-shadow 35ms linear, transform 35ms linear !important;
  width: 5rem;
}

.connection-choice::before {
  display: none;
}

.connection-choice img {
  filter: drop-shadow(0 2px 3px rgb(0 0 0 / 32%));
  height: 4.6rem;
  object-fit: contain;
  width: 4.6rem;
}

.connection-choice:hover {
  background-color: rgb(205, 24, 205) !important;
  border-color: #f8e4ac;
  box-shadow: 0 0 0 1px rgb(248 228 172 / 12%), 0 3px 8px rgb(0 0 0 / 24%);
  transform: translateY(-1px);
}

.connection-choice:active {
  box-shadow: 0 0 0 1px rgb(248 228 172 / 20%);
  transform: translateY(0) scale(0.97);
}

.question-choices {
  display: flex;
  gap: 10px;
  flex-direction: column;
}

/* Side by side only when symbols are all there is: beside text choices a row squashed those to slivers. */
.question-choices > .connection-choice {
  align-self: center;
}
.question-choices:has(> .connection-choice):not(:has(> :not(.connection-choice))) {
  align-items: center;
  flex-direction: row;
  gap: 1rem !important;
  justify-content: center;
  padding: 1.25rem;
}

.question-choices:has(.question-label) {
  padding: 10px;
}

:deep(.message-label) {
  .agility-icon, .combat-icon, .intellect-icon, .willpower-icon {
    display: contents;
    &::before {
      display: contents;
    }
  }
}

/* One row height for every choice of the list, a label's or an ability's (AGENTS.md, Screen
   rules: text choices): a one-line label no longer sits short beside a two-line ability. */
.question-choices button,
.question-choices :deep(.button) {
  min-height: 3.25rem;
}

/* On the 전체 선택 화면 a text choice is a parchment row, as on the generic choice screen
   (WideCardTile's icon rows): one height, its icon in a narrow slot, dark ink on the paper
   lit on the dark panel (AGENTS.md, Screen rules: text choices, dark candlelit). */
.fs .question-choices button,
.fs .question-choices a.button {
  /* A block, its icon set in the left padding: as a grid or a flex row each icon inside the words
     ("{skull} 선택") was a cell of its own, and the words after it fell to the next line. */
  position: relative;
  display: block;
  align-content: center;
  /* The old bar's height and type: the paper changed the colour, not how much it reads. */
  min-height: 3.25rem;
  padding: 6px 14px 6px 2.6rem;
  border: 1px solid rgba(60, 32, 10, 0.6);
  border-radius: 5px;
  background:
    var(--paper-candle-light),
    var(--paper-candle-dark),
    var(--paper-grain),
    var(--paper-stains),
    var(--paper-base);
  box-shadow: inset 0 0 14px rgba(50, 24, 6, 0.7), 0 3px 10px rgba(0, 0, 0, 0.8);
  color: var(--paper-ink);
  font-size: 1.2em;
  font-weight: 800;
  line-height: 1.25;
  text-transform: none;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}
.fs .question-choices button:not(.connection-choice)::before,
.fs .question-choices a.button::before {
  position: absolute;
  inset: 6px auto 6px 0;
  width: calc(2.6rem - 12px);
  display: grid;
  place-items: center;
  margin: 0;
  border-right: 1px solid rgba(60, 32, 10, 0.28);
  color: #3c200a;
  font-size: 1.1em;
}
.fs .question-choices button:hover,
.fs .question-choices a.button:hover {
  background:
    var(--paper-candle-light),
    var(--paper-candle-dark),
    var(--paper-grain),
    var(--paper-stains),
    var(--paper-base);
  border-color: var(--usable);
  box-shadow: inset 0 0 14px rgba(50, 24, 6, 0.7), 0 0 14px color-mix(in oklch, var(--usable) 45%, transparent);
}
.fs .question-choices button :deep(strong) {
  color: inherit;
}
.fs .question-choices button[disabled],
.fs .question-choices button[disabled]:hover {
  background: var(--paper-base) !important;
  opacity: 0.5;
  filter: grayscale(0.6);
}
/* A skill's own choice keeps its colour as the row's edge. */
.fs .question-choices button.skill-cost {
  border-color: var(--skill-cost);
  border-left-width: 4px;
}
</style>
