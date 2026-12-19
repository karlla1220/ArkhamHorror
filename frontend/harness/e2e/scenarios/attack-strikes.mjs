// An investigator's attack plays a strike per point of damage (fxTiming): on the board (E) a
// survivor takes one per point; a kill (A, the face-off) plays N-1 of them, then the finisher.
// A Machete's kill cleaves the card: its halves part along the cut without turning, so nothing
// reads twice, then fall. A .45 Automatic's shots go through (gunShots): nothing shows before a
// shot, each opens a hole in the picture's mask, the kill's last one too.
// A spell (Shrivelling) raises tentacles inside the scene card; its kill is the tentacles' grip
// on the face-off's picture.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const PRIEST = id(41)
const MINION = id(42)
const MACHETE = id(43)
const MINION_2 = id(44)
const GUN = id(45)
const MINION_3 = id(46)
const SHRIVELLING = id(47)
const MINION_4 = id(48)

export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(PRIEST, '01116'), debug.placeCard('c01001', PRIEST), debug.createCard(MINION, '01160'), debug.placeCard('c01001', MINION), debug.createCard(MACHETE, '01020'), debug.placeCard('c01001', MACHETE), debug.createCard(MINION_2, '01160'), debug.placeCard('c01001', MINION_2), debug.createCard(GUN, '01016'), debug.placeCard('c01001', GUN), debug.createCard(MINION_3, '01160'), debug.placeCard('c01001', MINION_3), debug.createCard(SHRIVELLING, '01060'), debug.placeCard('c01001', SHRIVELLING), debug.createCard(MINION_4, '01160'), debug.placeCard('c01001', MINION_4)]) await engine.raw(m)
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

// A gun's shots: at the FX's first frame nothing of the shot shows yet (no scrap, rim or tracer
// waiting on the picture); then the most holes cut through any picture's mask.
const watchGun = () => {
  const seen = (window.__gun = { early: null, holes: 0, rims: 0, at: [] })
  const holes = (el) => (getComputedStyle(el).maskImage.match(/radial-gradient/g) ?? []).length
  const tick = () => {
    const fx = document.querySelector('.playback-fx--firearm, .attack-faceoff--firearm')
    if (fx && seen.early === null)
      seen.early = [...document.querySelectorAll('.attack-shot i, .playback-fx__rim, .enemy-defeat-art__gun-rim')].filter((e) => Number(getComputedStyle(e).opacity) > 0.05).length
    for (const el of document.querySelectorAll('.scene-face__frame, .enemy-defeat-art__img, .card-wrapper > img')) seen.holes = Math.max(seen.holes, holes(el))
    const rims = [...document.querySelectorAll('.playback-fx__rim')]
    seen.rims = Math.max(seen.rims, rims.length + document.querySelectorAll('.enemy-defeat-art__gun-rim').length)
    // where each hole is, in % of its layer: the same on every seat
    if (rims.length > seen.at.length) seen.at = rims.map((r) => [r.offsetLeft / r.parentElement.offsetWidth, r.offsetTop / r.parentElement.offsetHeight].map((v) => Math.round(v * 100)))
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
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
        // The finisher's halves with their parting on them: before that (a loaded machine) the halves
        // there are the pre-strike's, which cleave and close, and read mid-motion.
        await p.waitForFunction(() => {
          const halves = [...document.querySelectorAll('.attack-faceoff .enemy-defeat-art__half')]
          return halves.length === 2 && halves.every((h) => h.getAnimations().some((an) => an.animationName === 'ed-blade-part'))
        }, null, { timeout: 10000 })
        // Parted along the cut (translate), not turned (rotate), still whole: the fall comes after.
        // Read in the hold, 40% into the parting (18-55%), whatever the machine's load: the part
        // animation paused there, counted from its own delay.
        return p.evaluate(() => [...document.querySelectorAll('.attack-faceoff .enemy-defeat-art__half')].map((h) => {
          for (const an of h.getAnimations()) {
            if (an.animationName !== 'ed-blade-part') continue
            const t = an.effect.getTiming()
            an.pause()
            an.currentTime = t.delay + t.duration * 0.4
          }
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
  },  {
    name: 'E: a .45 Automatic\'s 2 damage on the Ghoul Priest: two holes, nothing before the shots',
    run: async (c) => {
      const page = c.page('roland')
      const other = c.page('daisy')
      await page.evaluate(watchGun)
      await other.evaluate(watchGun)
      const g = await c.engine.get()
      const gun = Object.values(g.assets).find((a) => a.cardId === GUN)
      await c.engine.raw(dealDamage((await enemyOf(c, PRIEST)).id, 2, { tag: 'AssetSource', contents: gun.id }))
      await page.waitForSelector('.playback-fx--firearm', { timeout: 30000 })
      await page.waitForTimeout(1200)
      const seen = await page.evaluate(() => window.__gun)
      const theirs = await other.evaluate(() => window.__gun)
      if (seen.early !== 0 || seen.holes !== 2 || seen.rims !== 2) throw new Error(`gun E ${JSON.stringify(seen)}`)
      if (JSON.stringify(theirs.at) !== JSON.stringify(seen.at)) throw new Error(`seats differ ${JSON.stringify([seen, theirs])}`)
      return JSON.stringify({ seen, theirs })
    },
  },
  {
    name: 'A: a .45 Automatic kills the third Ghoul Minion: one shot, then the killing hole, nothing before; it sinks down',
    run: async (c) => {
      const page = c.page('roland')
      await c.sleep(3000)
      await page.evaluate(watchGun)
      const g = await c.engine.get()
      const gun = Object.values(g.assets).find((a) => a.cardId === GUN)
      await c.engine.raw(dealDamage((await enemyOf(c, MINION_3)).id, 2, { tag: 'AssetSource', contents: gun.id }))
      await page.waitForSelector('.attack-faceoff--firearm', { timeout: 30000 })
      await page.waitForTimeout(2000)
      const seen = await page.evaluate(() => window.__gun)
      // the art gives way: down out of its place, not thrown aside (that is the blunt's)
      const [x = 0, y = 0] = await page.evaluate(() => {
        const t = getComputedStyle(document.querySelector('.attack-faceoff .enemy-defeat-art__body')).translate
        return t === 'none' ? [] : t.split(' ').map(parseFloat)
      })
      // the one shot before the finisher, then the finisher's mask with both holes
      if (seen.early !== 0 || seen.holes !== 2 || seen.rims !== 2) throw new Error(`gun A ${JSON.stringify(seen)}`)
      if (!(y > 4) || Math.abs(x) > 1) throw new Error(`gun A falls ${JSON.stringify({ x, y })}`)
      return JSON.stringify({ ...seen, fall: [x, y] })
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
      const minion = Object.values(g.enemies).find((e) => e.cardId === MINION_4)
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
