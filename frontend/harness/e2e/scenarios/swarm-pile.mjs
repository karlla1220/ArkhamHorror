// A swarm host's swarm cards fold into one pill under it (SwarmPile), engaged as at a location:
// a press fans them out as scene cards and a second folds them; a hit on one brings it out of
// the pill as a scene card (its host's art, not a card back) for its weapon's FX, both windows.
// Pack of Vooniths (Swarming 1) engaged with Roland.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const VOONITHS = id(61)
const MACHETE = id(62)

export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(MACHETE, '01020'), debug.placeCard('c01001', MACHETE), debug.createCard(VOONITHS, '06151'), debug.placeCard('c01001', VOONITHS)]) await engine.raw(m)
}

const dealDamage = (enemyId, n, source) => ({
  tag: 'DamageMessage',
  contents: {
    tag: 'DealDamage_',
    contents: [{ tag: 'EnemyTarget', contents: enemyId }, {
      damageAssignmentSource: source, damageAssignmentAmount: n,
      damageAssignmentDamageEffect: 'AttackDamageEffect', damageAssignmentDirect: false, damageAssignmentDelayed: false,
    }],
  },
})

export const steps = [
  {
    name: 'Engaged: the host is one card with a pill of its swarm; a press fans them out, a second folds them',
    run: async (c) => {
      const p = c.page('roland')
      await p.waitForSelector('.engaged-enemy-thumb + .swarm-pile .swarm-indicator', { timeout: 30000 })
      const thumbs = await p.locator('.engaged-enemy-thumb').count()
      const count = await p.locator('.swarm-indicator__count').first().innerText()
      if (thumbs !== 1 || count.trim() !== '1') throw new Error(`thumbs ${thumbs}, pill ${count}`)
      await p.locator('.swarm-indicator').first().click()
      await p.waitForSelector('.swarm-pile__fan .scene-face', { timeout: 5000 })
      await p.locator('.swarm-indicator').first().click()
      await p.waitForSelector('.swarm-pile__fan', { state: 'detached', timeout: 5000 })
      return `one thumb, pill ${count}`
    },
  },
  {
    name: 'A Machete hits the swarm card: it comes out of the pill as a scene card and takes the blade, in both windows',
    run: async (c) => {
      const g = await c.engine.get()
      const machete = Object.values(g.assets).find((a) => a.cardId === MACHETE)
      const swarm = Object.values(g.enemies).find((e) => e.placement.tag === 'AsSwarm')
      const out = c.names.slice(0, 2).map((n) => c.page(n).waitForSelector('.swarm-pile__popped .scene-face', { timeout: 20000 })
        .then(() => c.page(n).waitForSelector('.swarm-pile__popped .playback-fx--blade', { timeout: 5000 }))
        .then(() => c.page(n).evaluate(() => !!document.querySelector('.swarm-pile__popped img[src*="back_player"]')))
        .then((back) => { if (back) throw new Error(`${n}: a card back came out`) }))
      await c.engine.raw(dealDamage(swarm.id, 1, { tag: 'AssetSource', contents: machete.id }))
      await Promise.all(out)
      await c.page('roland').waitForSelector('.swarm-pile__popped', { state: 'detached', timeout: 15000 })
      return 'out, struck, back in'
    },
  },
]
