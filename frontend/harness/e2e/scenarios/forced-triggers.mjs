// A question of only forced abilities is the centre modal (surface forcedTriggers), never
// the reaction dock. Roland has two Dissonant Voices in his threat area; the round runs on
// from the enemy phase, and at its end both "Forced - At the end of the round: discard"
// fire together: first one tile each, picked in the order they resolve, then the one left
// as its card, text and 계속. Both end up discarded.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const VOICES = [id(971), id(972)]
export async function setup({ engine, debug }) {
  for (const v of VOICES) for (const m of [debug.createCard(v, '01165'), debug.placeCard('c01001', v)]) await engine.raw(m)
}

const modal = (p) => p.locator('.fs', { has: p.locator('.fs-eyebrow', { hasText: '강제 격발' }) })
const voicesInPlay = async (c) =>
  Object.values((await c.engine.get()).treacheries).filter((t) => t.cardCode === 'c01165').length

// Upkeep's draws show as reveals or draw spotlights that wait for a press: close them as they come.
function closeReveals(c) {
  let on = true
  const done = (async () => {
    while (on) {
      for (const n of c.names) await c.page(n).locator('.crf-backdrop .crf-continue-btn, .spotlight .spotlight__ok').first().click({ timeout: 200 }).catch(() => {})
      await c.sleep(200)
    }
  })()
  return async () => { on = false; await done }
}

export const steps = [
  {
    name: 'both Voices in play; the round runs to its end',
    run: async (c) => {
      await c.until('two Voices in play', async () => ((await voicesInPlay(c)) === 2 ? true : `${await voicesInPlay(c)}`), 10000)
      const stop = closeReveals(c)
      await c.engine.raw({ tag: 'Begin', contents: 'EnemyPhase' })
      const p = c.page('roland')
      await c.until('the forced modal', async () => ((await modal(p).count()) ? true : 'none'), 40000)
      await stop()
      return 'the forced modal is up'
    },
  },
  {
    name: 'two forced abilities: the centre modal, one tile each; the reaction dock stays empty',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('two tiles', async () => ((await modal(p).locator('.wide-tile').count()) === 2 ? true : `${await modal(p).locator('.wide-tile').count()}`), 10000)
      const dock = await p.locator('.reaction-stack-panel .trigger-group').count()
      if (dock) throw new Error(`the reaction dock also shows ${dock} group(s)`)
      await p.screenshot({ path: `${c.outDir}/forced-several.png` })
      await c.press(modal(p).locator('.wide-tile').first())
      return 'picked the first'
    },
  },
  {
    name: 'one left: its card, its text and 계속',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('the single modal', async () =>
        (await modal(p).locator('.wide-tile').count()) === 0 && (await modal(p).locator('.fs-primary').count()) ? true : 'not yet', 20000)
      await c.sleep(1500) // past any fade-in
      await p.screenshot({ path: `${c.outDir}/forced-one.png` })
      await c.press(modal(p).locator('.fs-primary'))
      await c.until('both discarded', async () => ((await voicesInPlay(c)) === 0 ? true : `${await voicesInPlay(c)} left`), 20000)
      return 'both discarded'
    },
  },
]
