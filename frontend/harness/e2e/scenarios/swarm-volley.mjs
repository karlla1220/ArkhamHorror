// Swarms when more than one card matters at once. Roland is engaged with a Swarm of Spiders
// (Swarming 2) and two Packs of Vooniths (Swarming 1, health 2).
// - Arming 전투 on the dock (a pick on the board) fans the spiders' pill by itself, its cards the
//   targets; Esc folds it.
// - One effect (Roland's Machete, one batch) hits a swarm card of each Pack: both come out of their
//   pills at once, in both windows, each inside the map's view (the cut-in camera frames a folded
//   target by its pill), and go back in.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const SPIDERS = id(92)
const PACKS = [id(93), id(95)]
const MACHETE = id(94)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(MACHETE, '01020'), debug.placeCard('c01001', MACHETE),
    debug.createCard(SPIDERS, '06102'), debug.placeCard('c01001', SPIDERS),
    ...PACKS.flatMap((p) => [debug.createCard(p, '06151'), debug.placeCard('c01001', p)]),
  ]) await engine.raw(m)
}

const deal = (enemyId, source) => ({
  tag: 'DamageMessage',
  contents: {
    tag: 'DealDamage_',
    contents: [{ tag: 'EnemyTarget', contents: enemyId }, {
      damageAssignmentSource: source, damageAssignmentAmount: 1,
      damageAssignmentDamageEffect: 'AttackDamageEffect', damageAssignmentDirect: false, damageAssignmentDelayed: false,
    }],
  },
})

// The most swarm cards out at once, and whether each was inside the map's view and clear of the
// cut-in's band when it was.
const watch = () => {
  const seen = (window.__swarmOut = { most: 0, hidden: 0 })
  const tick = () => {
    const outs = [...document.querySelectorAll('.swarm-pile__out')]
    seen.most = Math.max(seen.most, outs.length)
    const map = document.querySelector('.location-cards-container')?.getBoundingClientRect()
    const band = document.querySelector('.attack-cutin-ribbon__band')?.getBoundingClientRect()
    if (map && outs.length >= 2) {
      for (const o of outs) {
        const r = o.getBoundingClientRect()
        const cy = r.top + r.height / 2
        const outside = cy < map.top || cy > map.bottom || r.right < map.left || r.left > map.right
        const under = band && cy > band.top && cy < band.bottom && r.right > band.left && r.left < band.right
        if (outside || under) seen.hidden++
      }
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: "Arming 전투 fans the spiders' pill by itself; Esc folds it",
    run: async (c) => {
      if (c.touch) return 'skipped: the dock arms a pick with a mouse'
      const p = c.page('roland')
      await p.locator('[data-dock-category="fight"]').first().click()
      await p.waitForSelector('.swarm-pile__fan .scene-face', { timeout: 5000 })
      await p.keyboard.press('Escape')
      await p.waitForSelector('.swarm-pile__fan', { state: 'detached', timeout: 5000 })
      return 'fanned, folded'
    },
  },
  {
    name: 'One effect hits a swarm card of each Pack: both come out at once, in view, in both windows',
    run: async (c) => {
      const seats = ['roland', 'daisy']
      for (const s of seats) await c.page(s).evaluate(watch)
      const g = await c.engine.get()
      const source = { tag: 'AssetSource', contents: Object.values(g.assets).find((a) => a.cardId === MACHETE).id }
      const swarmOf = (cardId) => {
        const host = Object.values(g.enemies).find((e) => e.cardId === cardId)
        return Object.values(g.enemies).find((e) => e.placement.tag === 'AsSwarm' && e.placement.swarmHost === host.id)
      }
      await c.engine.raw({ tag: 'Run', contents: PACKS.map((p) => deal(swarmOf(p).id, source)) })
      for (const s of seats) {
        await c.page(s).waitForFunction(() => window.__swarmOut.most >= 2, null, { timeout: 20000 })
        await c.page(s).waitForSelector('.swarm-pile__out', { state: 'detached', timeout: 15000 })
        const seen = await c.page(s).evaluate(() => window.__swarmOut)
        if (seen.hidden > 0) throw new Error(`${s}: a swarm card out of view or under the band (${seen.hidden} frames)`)
      }
      return 'two out, in view, back in'
    },
  },
]
