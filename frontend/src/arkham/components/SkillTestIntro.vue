<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSkillTestIntro } from '@/arkham/composables/useSkillTestIntro'
import { useLogPlayback } from '@/arkham/composables/useLogPlayback'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { skillTestCause, type SkillTestCause } from '@/arkham/skillTestCause'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

/* A skill test never just appears. When a new test starts:
 *  - the player who caused it by clicking sees what they clicked fly into the test
 *    screen's header;
 *  - after a revelation, the revealed card flies there once "continue" is pressed;
 *  - everyone else first sees the cause (whose action, which location, agenda,
 *    threat-area card...) for a moment, then that card flies into the header.
 * The test screen is laid out but invisible meanwhile (useSkillTestIntro). Only
 * transform and opacity are animated: no blur, no filter. */
const props = defineProps<{ game: Game; playerId: string }>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const intro = useSkillTestIntro()
const playback = useLogPlayback()
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

const CAUSE_MS = 900
const FLY_MS = 450
const SLOT_WAIT_MS = 600

const shown = ref<{ cause: SkillTestCause; line: string; chip: string } | null>(null)
const causeArt = ref<HTMLElement | null>(null)
let run = 0

// Where the cause sits on screen: its HUD tile, the hand (a card's entity takes its card's
// id), then the board.
function causeRect(entityId: string | null): DOMRect | null {
  if (!entityId) return null
  const id = CSS.escape(entityId)
  const el = [
    ...document.querySelectorAll(`.hud-tile[data-entity-id="${id}"]`),
    ...document.querySelectorAll(`.card-container[data-index="${id}"]`),
    ...document.querySelectorAll(`[data-enemy-id="${id}"], [data-engaged-enemy-id="${id}"]`),
    ...document.querySelectorAll(`.card--locations[data-id="${id}"]`),
    ...document.querySelectorAll(`[data-entity-id="${id}"], [data-id="${id}"]`),
  ].find((e) => {
    const r = e.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight
  })
  // a location's scene tile holds the whole card image, cropped: its own box is what shows
  return el ? (el.matches('.card--locations') ? el : el.querySelector('img') ?? el).getBoundingClientRect() : null
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const skillLabel = (skill: string) => {
  const key = skill.replace(/^Skill/, '').toLowerCase()
  return t(`log.icon.${key}`)
}

function describe(cause: SkillTestCause): { line: string; chip: string } {
  const test = props.game.skillTest
  const inv = props.game.investigators[cause.investigatorId]
  const who = inv?.name?.title ? localizedInvestigatorName(inv.name.title) : ''
  const skills = (test?.skills ?? []).map(skillLabel).join(' / ')
  const chip = cause.kind === 'action' && test?.action
    ? `${t('hud.skillTest.cause.action')} · ${t(`hud.skillTest.actionName.${test.action}`, test.action)}`
    : t(`hud.skillTest.cause.${cause.kind}`)
  return { line: t('hud.skillTest.causeLine', { name: who, skills }), chip }
}

async function landingSlot(): Promise<DOMRect | null> {
  const until = Date.now() + SLOT_WAIT_MS
  while (Date.now() < until) {
    await nextTick()
    const slot = document.querySelector('.st-cause-slot')
    if (slot) return slot.getBoundingClientRect()
    await wait(50)
  }
  return null
}

async function fly(from: DOMRect, image: string, to: DOMRect, mine: number) {
  const img = document.createElement('img')
  img.src = image
  img.className = 'skill-test-intro-flyer'
  Object.assign(img.style, {
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
  })
  document.body.appendChild(img)
  await nextTick()
  requestAnimationFrame(() => {
    img.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`
  })
  await wait(FLY_MS * 0.5)
  if (mine === run) intro.pending.value = false
  await wait(FLY_MS * 0.6)
  img.remove()
}

async function introduce(mine: number) {
  const test = props.game.skillTest
  if (!test) return
  intro.pending.value = true
  try {
    const cause = skillTestCause(props.game, test, dbCards)
    // Behind a reveal the cause was on screen already; behind the log's playback it was not.
    const afterReveal = uiLock.value && !playback.holding.value
    while (uiLock.value) {
      await wait(100)
      if (mine !== run) return
    }
    const mineToStart = props.game.investigators[test.investigator]?.playerId === props.playerId
    let from: { rect: DOMRect; image: string | null } | null = null
    const fromCentre = () => {
      const w = 190, h = 266
      return { rect: new DOMRect(window.innerWidth / 2 - w / 2, window.innerHeight / 2 - h / 2, w, h), image: cause.image }
    }
    if (afterReveal) {
      from = fromCentre()
    } else if (mineToStart) {
      // My own test: I know why it is happening, so no cause card, just the flight from
      // where the cause sits (the HUD, the board), or from the middle when it is not on screen.
      const rect = causeRect(cause.entityId)
      from = rect ? { rect, image: cause.image } : fromCentre()
    } else if (cause.image) {
      shown.value = { cause, ...describe(cause) }
      await wait(CAUSE_MS)
      if (mine !== run) return
      const art = causeArt.value?.getBoundingClientRect() ?? null
      shown.value = null
      from = art ? { rect: art, image: cause.image } : null
    }
    if (!from?.image) return
    const slot = await landingSlot()
    if (!slot || mine !== run) return
    await fly(from.rect, from.image, slot, mine)
  } finally {
    if (mine === run) {
      intro.pending.value = false
      shown.value = null
    }
  }
}

watch(
  () => props.game.skillTest?.id ?? null,
  (id, previous) => {
    if (!id || id === previous) return
    run += 1
    void introduce(run)
  },
)

const sideways = computed(() => shown.value?.cause.sideways ?? false)

onBeforeUnmount(() => {
  run += 1
  intro.pending.value = false
})
</script>

<template>
  <Teleport to="body">
    <transition name="st-cause">
      <div v-if="shown" class="st-cause-card" role="status" aria-live="polite">
        <img
          ref="causeArt"
          :src="shown.cause.image ?? ''"
          alt=""
          class="st-cause-card__art"
          :class="{ 'st-cause-card__art--sideways': sideways }"
        />
        <div class="st-cause-card__text">
          <span class="st-cause-card__chip" :class="`st-cause-card__chip--${shown.cause.kind}`">{{ shown.chip }}</span>
          <h3 class="st-cause-card__name">{{ shown.cause.name }}</h3>
          <p class="st-cause-card__line">{{ shown.line }}</p>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.st-cause-card {
  position: fixed;
  left: 50%;
  top: 42%;
  transform: translate(-50%, -50%);
  z-index: 1150;
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 420px;
  max-width: min(620px, 92vw);
  padding: 16px 24px 16px 16px;
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(29, 37, 51, 0.97), rgba(18, 24, 34, 0.97));
  border: 1.5px solid var(--gothic-brass-strong, #b89a5c);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.65);
  pointer-events: none;
}

.st-cause-card__art {
  width: 120px;
  height: 168px;
  object-fit: cover;
  border-radius: 7px;
  flex: none;
}

.st-cause-card__art--sideways {
  width: 168px;
  height: 120px;
}

.st-cause-card__chip {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 800;
  color: #1d1608;
  background: var(--gothic-gold-bright);
}

.st-cause-card__chip--location { background: #8fb8e0; }
.st-cause-card__chip--agenda,
.st-cause-card__chip--act { background: #e08f8f; }
.st-cause-card__chip--threat { background: #c9a4ff; }
.st-cause-card__chip--revelation { background: #ffb36b; }
.st-cause-card__chip--enemy { background: #e0a08f; }

.st-cause-card__name {
  margin: 8px 0 2px;
  font-family: var(--gothic-serif);
  font-size: 1.5rem;
  color: var(--gothic-gold-bright);
}

.st-cause-card__line {
  margin: 4px 0 0;
  font-size: 0.95rem;
  color: #d8ccb0;
}

.st-cause-enter-active,
.st-cause-leave-active {
  transition: opacity 0.2s ease;
}

.st-cause-enter-from,
.st-cause-leave-to {
  opacity: 0;
}
</style>

<style>
/* Lives on <body>, outside the component's scope. */
.skill-test-intro-flyer {
  position: fixed;
  z-index: 1160;
  object-fit: cover;
  border-radius: 7px;
  transform-origin: 0 0;
  transition: transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1);
  pointer-events: none;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55);
}
</style>
