// An investigator's attack plays a strike per point of damage (fxTiming): on the board (E) a
// survivor takes one per point; a kill (A, the face-off) plays N-1 of them, then the finisher.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const PRIEST = id(41)
const MINION = id(42)

export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(PRIEST, '01116'), debug.placeCard('c01001', PRIEST), debug.createCard(MINION, '01160'), debug.placeCard('c01001', MINION)]) await engine.raw(m)
}

const dealDamage = (enemyId, n) => ({
  tag: 'DamageMessage',
  contents: {
    tag: 'DealDamage_',
    contents: [{ tag: 'EnemyTarget', contents: enemyId }, {
      damageAssignmentSource: { tag: 'InvestigatorSource', contents: 'c01001' }, damageAssignmentAmount: n,
      damageAssignmentDamageEffect: 'AttackDamageEffect', damageAssignmentDirect: false, damageAssignmentDelayed: false,
    }],
  },
})

const watch = () => {
  const seen = (window.__fx = { maxStrikes: 0, faceoff: false, finisher: null, t: {} })
  const t0 = performance.now()
  const check = () => {
    const s = document.querySelectorAll('.playback-fx__strike').length
    seen.maxStrikes = Math.max(seen.maxStrikes, s)
    if (s && seen.t.strike === undefined) seen.t.strike = Math.round(performance.now() - t0)
    if (document.querySelector('.attack-faceoff')) seen.faceoff = true
    const f = document.querySelector('.enemy-defeat-art')
    if (f) seen.finisher = f.className
  }
  setInterval(check, 30)
}

const enemyOf = async (c, cardId) => Object.values((await c.engine.get()).enemies).find((e) => e.cardId === cardId)

export const steps = [
  {
    name: 'E: 3 damage on the Ghoul Priest plays 3 strikes on the board',
    run: async (c) => {
      const film = await c.window('roland', { video: true })
      await c.sleep(1500)
      await film.page.evaluate(watch)
      const priest = await enemyOf(c, PRIEST)
      await c.engine.raw(dealDamage(priest.id, 3))
      await c.sleep(4500)
      const seen = await film.page.evaluate(() => window.__fx)
      await film.stop('attack-strikes-e')
      if (seen.maxStrikes !== 3) throw new Error(`strikes ${JSON.stringify(seen)}`)
      return JSON.stringify(seen)
    },
  },
  {
    name: 'A: 2 damage kills the Ghoul Minion: one strike, then the finisher, in the face-off',
    run: async (c) => {
      const film = await c.window('roland', { video: true })
      await c.sleep(1500)
      await film.page.evaluate(watch)
      const minion = await enemyOf(c, MINION)
      await c.engine.raw(dealDamage(minion.id, 2))
      await c.sleep(5000)
      const seen = await film.page.evaluate(() => window.__fx)
      await film.stop('attack-strikes-a')
      if (!seen.faceoff || seen.maxStrikes !== 1 || !seen.finisher) throw new Error(`faceoff ${JSON.stringify(seen)}`)
      return JSON.stringify(seen)
    },
  },
]
