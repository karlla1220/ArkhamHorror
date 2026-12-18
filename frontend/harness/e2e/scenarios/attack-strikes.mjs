// An investigator's attack plays a strike per point of damage (fxTiming): on the board (E) a
// survivor takes one per point; a kill (A, the face-off) plays N-1 of them, then the finisher.
// A Machete's kill cleaves the card: its halves part along the cut without turning, so nothing
// reads twice, then fall. A spell (Shrivelling) raises tentacles inside the scene card; its kill is
// the tentacles' grip on the face-off's picture.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const PRIEST = id(41)
const MINION = id(42)
const MACHETE = id(43)
const MINION_2 = id(44)
const SHRIVELLING = id(45)
const MINION_3 = id(46)

export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(PRIEST, '01116'), debug.placeCard('c01001', PRIEST), debug.createCard(MINION, '01160'), debug.placeCard('c01001', MINION), debug.createCard(MACHETE, '01020'), debug.placeCard('c01001', MACHETE), debug.createCard(MINION_2, '01160'), debug.placeCard('c01001', MINION_2), debug.createCard(SHRIVELLING, '01060'), debug.placeCard('c01001', SHRIVELLING), debug.createCard(MINION_3, '01160'), debug.placeCard('c01001', MINION_3)]) await engine.raw(m)
}

const dealDamage = (enemyId, n, source = { tag: 'InvestigatorSource', contents: 'c01001' }) => ({
  tag: 'DamageMessage',
  contents: {
    tag: 'DealDamage_',
    contents: [{ tag: 'EnemyTarget', contents: enemyId }, {
      damageAssignmentSource: source, damageAssignmentAmount: n,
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
  },  {
    name: 'A: a Machete kills the second Ghoul Minion: the blade finisher parts the halves, opaque and unturned',
    run: async (c) => {
      const g = await c.engine.get()
      const machete = Object.values(g.assets).find((a) => a.cardId === MACHETE)
      const minion = Object.values(g.enemies).find((e) => e.cardId === MINION_2)
      const p = c.page('roland')
      const parted = p.waitForSelector('.attack-faceoff .enemy-defeat-art--blade', { timeout: 30000 }).then(async () => {
        await p.waitForTimeout(1800) // the finisher's halves parted, before they fall
        // Parted along the cut (translate), not turned (rotate), still whole: the fall comes after.
        return p.evaluate(() => [...document.querySelectorAll('.attack-faceoff .enemy-defeat-art__half')].map((h) => {
          const cs = getComputedStyle(h)
          const [x = 0, y = 0] = cs.translate === 'none' ? [] : cs.translate.split(' ').map(parseFloat)
          return { turned: cs.rotate !== 'none' && parseFloat(cs.rotate) !== 0, moved: Math.hypot(x, y), opacity: Number(cs.opacity) * Number(getComputedStyle(h.querySelector('img')).opacity) }
        }))
      })
      await c.engine.raw(dealDamage(minion.id, 2, { tag: 'AssetSource', contents: machete.id }))
      const halves = await parted
      if (halves.length !== 2 || halves.some((h) => h.turned || h.moved < 4 || h.opacity < 1)) throw new Error(`halves ${JSON.stringify(halves)}`)
      return JSON.stringify(halves)
    },
  },
  {
    name: 'E: a spell on the Ghoul Priest raises tentacles inside its scene card',
    run: async (c) => {
      const g = await c.engine.get()
      const spell = Object.values(g.assets).find((a) => a.cardId === SHRIVELLING)
      const priest = Object.values(g.enemies).find((e) => e.cardId === PRIEST)
      // every seat plays it (playback is the same on every seat)
      const drawn = Promise.all(['roland', 'daisy'].map((seat) => c.page(seat)).map((p) => p.waitForSelector('.scene-face__spell-canvas', { timeout: 30000 }).then(() => p.waitForTimeout(900)).then(() =>
        // the canvas has the card's size and something drawn on it
        p.evaluate(() => {
          const cv = document.querySelector('.scene-face__spell-canvas')
          const ctx = cv.getContext('2d')
          const { data } = ctx.getImageData(0, 0, cv.width, cv.height)
          let inked = 0
          for (let i = 3; i < data.length; i += 4) if (data[i] > 0) inked++
          return { w: cv.offsetWidth, h: cv.offsetHeight, inked }
        }),
      )))
      await c.engine.raw(dealDamage(priest.id, 1, { tag: 'AssetSource', contents: spell.id }))
      const seen = await drawn
      if (seen.some((v) => v.w < 20 || v.inked < 50)) throw new Error(`tentacles ${JSON.stringify(seen)}`)
      return JSON.stringify(seen)
    },
  },
  {
    name: 'A: a spell kills the third Ghoul Minion: the face-off ends in the tentacles\' grip',
    run: async (c) => {
      const g = await c.engine.get()
      const spell = Object.values(g.assets).find((a) => a.cardId === SHRIVELLING)
      const minion = Object.values(g.enemies).find((e) => e.cardId === MINION_3)
      const p = c.page('roland')
      const gripped = p.waitForSelector('.attack-faceoff .enemy-defeat-art--spell .enemy-defeat-art__spell-canvas', { timeout: 30000 })
      await c.engine.raw(dealDamage(minion.id, 2, { tag: 'AssetSource', contents: spell.id }))
      await gripped
      // no strike before the grip: the spell's finisher is its whole kill
      const strikes = await p.evaluate(() => document.querySelectorAll('.attack-faceoff .playback-fx__strike').length)
      if (strikes) throw new Error(`strikes before the grip: ${strikes}`)
      return 'gripped'
    },
  },
]
