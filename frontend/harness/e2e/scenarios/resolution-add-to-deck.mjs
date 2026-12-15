// A card added to a deck as a resolution ends: The Gathering's Resolution 1. Every seat reads
// the story on the choice window, one goes on for all; then the lead is asked whether Lita Chantler
// joins a deck. That question is the scenario's, not the act's: it stands on the generic
// choice screen with Lita's card, never on the act's advance spotlight, though the act is
// still on the board (scenario.inResolution; AGENTS.md: the 진행 장면 is an act or agenda
// being resolved). The reason to add her is in the story, which the game's undo shows again.
import { surface, everyWindow } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

export async function setup() {}

const titleOf = (c, seat) => c.page(seat).evaluate(() => [...document.querySelectorAll('.fs-title')].map((e) => e.textContent.trim()).join(' | '))

export const steps = [
  {
    name: "Roland's turn: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Resolution 1 → every window reads its story on the choice window',
    run: async (c) => {
      await c.engine.raw({ tag: 'ScenarioResolution', contents: { tag: 'Resolution', contents: 1 } })
      await everyWindow(c, 'the story', (s) => surface(s, 'choiceWindow'))
      for (const seat of c.names) await c.until(`${seat}'s story title`, async () => (await titleOf(c, seat)).includes('결말 1') || await titleOf(c, seat))
    },
  },
  {
    name: 'Roland goes on (계속; the story closes for every seat) → the lead is asked whether Lita joins a deck, on the generic choice screen with her card; no window shows the act spotlight',
    shot: 'add-to-deck',
    run: async (c) => {
      await c.answer('roland', (p) => p.locator('.choice-modal-stage .question-choices button').first())
      await c.until("roland's add-to-deck question", async () => {
        const s = await c.read('roland')
        if (!surface(s, 'genericChoice')) return `roland sees ${s.surfaces.map((x) => x.kind).join('+')}`
        const title = await titleOf(c, 'roland')
        if (!title.includes('리타')) return `titled ${title}`
        const card = await c.page('roland').locator('.gc-backdrop img[src*="01117"]').count()
        return card > 0 || "no Lita card on roland's screen"
      }, 30000)
      await everyWindow(c, 'no act spotlight', (s) => !surface(s, 'agendaAct'))
    },
  },
]
