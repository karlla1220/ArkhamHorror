// An enemy's attack as every window plays it (할당 전 재생): the Ghoul Minion's attack of
// opportunity on Roland winds up on its row, and with his assignment lunges and hits (no
// tokens) before the assignment modal opens, in his window and in Daisy's alike.
import { id, surface } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const GHOUL = id(31)

export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(GHOUL, '01160'), debug.placeCard('c01001', GHOUL)]) await engine.raw(m)
}

// When each part of the cut-in first shows, in ms from the step's start.
export const watchCutin = () => {
  const seen = (window.__cutin = {})
  const t0 = performance.now()
  const parts = [
    ['ribbon', '.attack-cutin-ribbon'],
    ['ready', '[data-attack-cutin~="ready"]'],
    ['lunge', '[data-attack-cutin~="lunge"], [data-attack-cutin~="strike"]'],
    ['hit', '.playback-fx--hit'],
    ['modal', '.damage-soak-backdrop'],
  ]
  const check = () => {
    for (const [k, sel] of parts) if (seen[k] === undefined && document.querySelector(sel)) seen[k] = Math.round(performance.now() - t0)
  }
  new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-attack-cutin'] })
}

export const steps = [
  {
    name: 'Resource → the attack: wind-up, then lunge and hit, then the assignment modal, in both windows',
    run: async (c) => {
      for (const n of ['roland', 'daisy']) await c.page(n).evaluate(watchCutin)
      await c.answer('roland', '[data-dock-category="resource"]')
      await c.until('the attack-order prompt in Roland\'s window', async () => !!surface(await c.read('roland'), 'targetPrompt'))
      await c.answer('roland', (p) => p.locator('.target-prompt-bar .wide-tile, .target-prompt-stage .wide-tile', { hasText: '구울 하수인' }))
      await c.until('damage assignment in Roland\'s window', async () => !!surface(await c.read('roland'), 'damageAssignment'), 20000)
      await c.sleep(500)
      const seen = {}
      for (const n of ['roland', 'daisy']) seen[n] = await c.page(n).evaluate(() => window.__cutin)
      for (const [n, s] of Object.entries(seen)) {
        if (s.ready === undefined || s.lunge === undefined || s.hit === undefined) throw new Error(`${n}: cut-in parts missing ${JSON.stringify(s)}`)
        if (!(s.ready < s.lunge && s.lunge <= s.hit)) throw new Error(`${n}: not wind-up → lunge → hit ${JSON.stringify(s)}`)
        if (s.hit - s.lunge > 500) throw new Error(`${n}: the hit lags the lunge ${JSON.stringify(s)}`)
      }
      if (!(seen.roland.modal > seen.roland.hit)) throw new Error(`Roland's assignment opened before the hit ${JSON.stringify(seen.roland)}`)
      return `roland ${JSON.stringify(seen.roland)} · daisy ${JSON.stringify(seen.daisy)}`
    },
  },
]
