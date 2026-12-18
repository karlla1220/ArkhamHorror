// One effect on several enemies (a volley): Daisy's Dynamite deals 3 to the Ghoul Priest, who
// stands, and to three Ghoul Minions, who die, in one batch (no reaction between: Daisy has none).
// The one left standing is hit on the board; the three killed go down together in one face-off,
// a triangle of three -- on every seat, and only once.
// The rows come as the engine writes them for Dynamite (area-probe runs, 2026-12-18): a damage
// row per enemy, each kill followed by its defeat and discard, all in the asset's block.
import { id } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const DYN = id(80)
const PRIEST = id(81)
const MINIONS = [id(82), id(83), id(84)]
const RAVENOUS = id(85)

export async function setup({ engine }) {
  await engine.raw(debug.createCard(DYN, '08616'))
  await engine.raw(debug.placeCard('c01002', DYN))
  for (const [cid, code] of [[PRIEST, '01116'], [RAVENOUS, '01161'], ...MINIONS.map((m) => [m, '01160'])]) {
    await engine.raw(debug.createCard(cid, code))
    await engine.raw(debug.placeCard('c01005', cid))
  }
}

const deal = (enemyId, source, amount = 3) => ({
  tag: 'DamageMessage',
  contents: {
    tag: 'DealDamage_',
    contents: [{ tag: 'EnemyTarget', contents: enemyId }, {
      damageAssignmentSource: source, damageAssignmentAmount: amount,
      damageAssignmentDamageEffect: 'NonAttackDamageEffect', damageAssignmentDirect: false, damageAssignmentDelayed: false,
    }],
  },
})

// What the seat saw: the most enemy hits on the board at once, how many face-offs opened and the
// most enemies one of them held.
const watch = () => {
  const seen = (window.__volley = { boardHits: 0, faceoffs: 0, cells: 0, triangle: false })
  let open = false
  const tick = () => {
    seen.boardHits = Math.max(seen.boardHits, document.querySelectorAll('.location-cards-container .playback-fx').length)
    const f = document.querySelector('.attack-faceoff')
    if (f && !open) seen.faceoffs++
    open = !!f
    if (f) {
      seen.cells = Math.max(seen.cells, f.querySelectorAll('.attack-faceoff__cell').length)
      seen.triangle ||= !!f.querySelector('.attack-faceoff__enemy--triangle')
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

const dynamite = async (c) => ({ tag: 'AssetSource', contents: Object.values((await c.engine.get()).assets).find((a) => a.cardId === DYN).id })
const enemyOf = async (c, cid) => Object.values((await c.engine.get()).enemies).find((e) => e.cardId === cid).id

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: 'the Dynamite hits four: the Priest on the board, the three Minions in one face-off, a triangle, on both seats',
    run: async (c) => {
      const seats = ['roland', 'daisy']
      for (const s of seats) await c.page(s).evaluate(watch)
      const src = await dynamite(c)
      const ids = await Promise.all([PRIEST, ...MINIONS].map((m) => enemyOf(c, m)))
      await c.engine.raw({ tag: 'Run', contents: ids.map((e) => deal(e, src)) })
      await c.page('daisy').waitForSelector('.attack-faceoff', { timeout: 30000 })
      await c.shot('faceoff', ['daisy'])
      await c.until('the playback to end', async () => !(await c.page('daisy').$('.attack-faceoff')), 20000)
      await c.sleep(1500)
      const seen = await Promise.all(seats.map((s) => c.page(s).evaluate(() => window.__volley)))
      for (const [i, v] of seen.entries()) {
        if (v.faceoffs !== 1 || v.cells !== 3 || !v.triangle) throw new Error(`${seats[i]}: ${JSON.stringify(v)}`)
      }
      return JSON.stringify(seen)
    },
  },
  {
    name: 'the Dynamite hits two who both stand: both are hit on the board at once, no face-off',
    run: async (c) => {
      const seats = ['roland', 'daisy']
      for (const s of seats) await c.page(s).evaluate(watch)
      const src = await dynamite(c)
      await c.engine.raw({ tag: 'Run', contents: [deal(await enemyOf(c, PRIEST), src, 1), deal(await enemyOf(c, RAVENOUS), src, 2)] })
      await c.until('both hit at once', async () => {
        const v = await Promise.all(seats.map((s) => c.page(s).evaluate(() => window.__volley)))
        return v.every((x) => x.boardHits >= 2) || JSON.stringify(v)
      }, 20000)
      await c.shot('board', ['daisy'])
      await c.sleep(3000)
      const seen = await Promise.all(seats.map((s) => c.page(s).evaluate(() => window.__volley)))
      if (seen.some((v) => v.faceoffs !== 0)) throw new Error(`a face-off: ${JSON.stringify(seen)}`)
      return JSON.stringify(seen)
    },
  },
]
