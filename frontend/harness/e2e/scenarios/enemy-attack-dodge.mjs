// A cancelled attack never lands: Roland Dodges the Ghoul Minion's attack of opportunity in its
// "when attacks" window. Its row winds up; no assignment is asked, so no lunge, no hit, no
// assignment modal, in his window and in Daisy's, and he takes nothing.
import { id, surface, tokens } from '../steps.mjs'
import { request } from '../../lib/api.mjs'
import { loginSeat } from '../seats.mjs'
import { watchCutin } from './enemy-attack-hit.mjs'

export const fixture = 'gathering-3p.json'
const GHOUL = id(31)
const DODGE = id(77)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(GHOUL, '01160'), debug.placeCard('c01001', GHOUL),
    debug.createCard(DODGE, '01023'), debug.toHand(DODGE, 'c01001'),
  ]) await engine.raw(m)
}

const rolandQuestion = async (c) => {
  const g = await c.engine.get()
  return { g, q: g.question?.[g.investigators.c01001.playerId] }
}

export const steps = [
  {
    name: 'The attack is Dodged: its wind-up only, no lunge, hit or assignment in either window',
    run: async (c) => {
      for (const n of ['roland', 'daisy']) await c.page(n).evaluate(watchCutin)
      await c.answer('roland', '[data-dock-category="resource"]')
      await c.until('the attack-order prompt', async () => !!surface(await c.read('roland'), 'targetPrompt'))
      await c.answer('roland', (p) => p.locator('.target-prompt-bar .wide-tile, .target-prompt-stage .wide-tile', { hasText: '구울 하수인' }))
      // The "when attacks" window offers Dodge; it is played by the engine's choice index.
      const at = await c.until('Dodge offered', async () => {
        let q = (await rolandQuestion(c)).q
        while (q && !q.choices && q.question) q = q.question
        const i = (q?.choices ?? []).findIndex((ch) => JSON.stringify(ch).includes(DODGE))
        return i >= 0 ? { i } : 'not yet'
      }, 20000)
      const { g } = await rolandQuestion(c)
      await request('PUT', `arkham/games/${g.id}`, { token: await loginSeat('roland'), body: { tag: 'Answer', contents: { choice: at.i, investigatorId: 'c01001' } } })
      await c.until('back to his action window', async () => {
        let q = (await rolandQuestion(c)).q
        while (q && q.tag !== 'PlayerWindowChooseOne' && q.question) q = q.question
        return q?.tag === 'PlayerWindowChooseOne' || 'not yet'
      }, 20000)
      await c.sleep(2500)
      for (const n of ['roland', 'daisy']) {
        const s = await c.page(n).evaluate(() => window.__cutin)
        if (s.ready === undefined) throw new Error(`${n}: no wind-up for the attack ${JSON.stringify(s)}`)
        for (const k of ['lunge', 'hit', 'modal']) if (s[k] !== undefined) throw new Error(`${n}: ${k} for a cancelled attack ${JSON.stringify(s)}`)
      }
      const roland = (await c.engine.get()).investigators.c01001
      if (tokens(roland, 'Damage') || tokens(roland, 'Horror')) throw new Error(`Roland took ${tokens(roland, 'Damage')} damage / ${tokens(roland, 'Horror')} horror`)
      return 'wind-up only; no lunge, hit or assignment; no damage'
    },
  },
]
