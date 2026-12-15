// A test with two cards behind it: Roland fights the Ghoul Priest with his .38 Special. The
// test is against the enemy and made with the weapon, and the test screen's head shows both in
// every window: the enemy as the card the test is against, the weapon over its corner, and
// the cause line names both as seals (AGENTS.md, the skill test's head: mockups C and D).
import { id, surface, everyWindow, enemy, fight } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const PRIEST = id(61)
const GUN = id(62)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(PRIEST, '01116'), debug.placeCard('c01001', PRIEST), // engaged with Roland
    debug.createCard(GUN, '01006'), debug.placeCard('c01001', GUN), // Roland's .38 Special
  ]) await engine.raw(m)
}

// The head as one window draws it: the card codes of the two cards, and the seals' words.
const head = (c, seat) =>
  c.page(seat).evaluate(() => {
    const w = document.querySelector('.skill-test-focus-wrapper')
    if (!w) return null
    const code = (el) => {
      const img = el?.matches('img') ? el : el?.querySelector('img')
      return img?.getAttribute('src')?.match(/(\d{5})/)?.[1] ?? null
    }
    return {
      target: code(w.querySelector('.st-card-pane .st-target-card')),
      source: code(w.querySelector('.st-card-pane .st-source-subcard')),
      seals: [...w.querySelectorAll('.st-cause-line .seal-ref')].length,
    }
  })

export const steps = [
  {
    name: "Roland's turn: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Roland fights the Ghoul Priest with his .38 Special → the combat test in every window',
    shot: 'two-sources',
    run: async (c) => {
      await fight(c, 'roland', (await enemy(c, '01116')).id, '38구경')
      await everyWindow(c, 'the combat test', (s) => surface(s, 'skillTest'))
    },
  },
  {
    name: "Every window's head: the Ghoul Priest is the card the test is against, the .38 Special over its corner, and the cause line names both",
    run: async (c) => {
      for (const seat of c.names) {
        await c.until(`${seat}'s head to show both cards`, async () => {
          const h = await head(c, seat)
          if (!h) return 'no test screen'
          if (h.target !== '01116') return `against ${h.target}`
          if (h.source !== '01006') return `made with ${h.source}`
          if (h.seals !== 2) return `${h.seals} seals in the cause line`
          return true
        })
      }
      return `${c.names.length} windows: 01116 with 01006, two seals`
    },
  },
]
