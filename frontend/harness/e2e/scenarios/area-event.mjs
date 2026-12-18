// Damage with a card behind it but no investigator's asset: who stands in the attacker's place.
// - A location's damage kills a Ghoul Minion: nobody controls the Study, so the Study's own art
//   stands where the investigator would, in the face-off.
// - Roland plays Dynamite Blast (an event) on the Study, where Wendy is engaged with a Hunting Nightgaunt
//   and a Yithian Observer (4 health each, both stand): the event's controller, Roland, attacks, and
//   both enemies are hit on the board at once (a volley), on every seat.
import { id, bringToFanFocus } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const BLAST = id(90)
const MINION = id(91)
const ICY = id(92)
const FLESH = id(93)

export async function setup({ engine }) {
  await engine.raw(debug.createCard(BLAST, '01024'))
  await engine.raw(debug.toHand(BLAST, 'c01001'))
  await engine.raw(debug.investigatorTokens('c01001', 'Resource', 5))
  for (const [cid, code] of [[MINION, '01160'], [ICY, '01172'], [FLESH, '01177']]) {
    await engine.raw(debug.createCard(cid, code))
    await engine.raw(debug.placeCard('c01005', cid))
  }
}

const watch = () => {
  const seen = (window.__src = { boardHits: 0, faceoff: null, ribbon: '' })
  const tick = () => {
    seen.boardHits = Math.max(seen.boardHits, document.querySelectorAll('.location-cards-container .playback-fx').length)
    const f = document.querySelector('.attack-faceoff')
    if (f && !seen.faceoff) seen.faceoff = { card: !!f.querySelector('.attack-faceoff__attacker-art--card'), name: f.querySelector('.attack-faceoff__name')?.textContent?.trim() }
    const r = document.querySelector('.attack-cutin-ribbon__sub')?.textContent?.trim()
    if (r) seen.ribbon = r
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
const seats = ['roland', 'daisy']
const seen = (c) => Promise.all(seats.map((s) => c.page(s).evaluate(() => window.__src)))

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: "the Study's damage kills a Ghoul Minion: the Study's art stands in the attacker's place",
    run: async (c) => {
      for (const s of seats) await c.page(s).evaluate(watch)
      const g = await c.engine.get()
      const study = Object.values(g.locations).find((l) => l.cardCode === 'c01111')
      const minion = Object.values(g.enemies).find((e) => e.cardId === MINION)
      await c.engine.raw({ tag: 'DamageMessage', contents: { tag: 'DealDamage_', contents: [{ tag: 'EnemyTarget', contents: minion.id }, {
        damageAssignmentSource: { tag: 'LocationSource', contents: study.id }, damageAssignmentAmount: 2,
        damageAssignmentDamageEffect: 'NonAttackDamageEffect', damageAssignmentDirect: false, damageAssignmentDelayed: false }] } })
      await c.page('daisy').waitForSelector('.attack-faceoff', { timeout: 30000 })
      await c.page('daisy').waitForTimeout(1500)
      await c.shot('card-attacker', ['daisy'])
      await c.until('the face-off to end', async () => !(await c.page('daisy').$('.attack-faceoff')), 20000)
      const v = await seen(c)
      if (v.some((x) => !x.faceoff?.card || x.faceoff.name !== '서재')) throw new Error(JSON.stringify(v))
      return JSON.stringify(v.map((x) => x.faceoff))
    },
  },
  {
    name: 'Roland plays Dynamite Blast on the Study: Roland attacks, both enemies are hit at once',
    run: async (c) => {
      for (const s of seats) await c.page(s).evaluate(watch)
      const p = c.page('roland')
      const card = p.locator(`.hand-fan > .card-container[data-index="${BLAST}"] .card.in-hand`)
      await p.locator(`.hand-fan > .card-container[data-index="${BLAST}"] .card.in-hand.card--can-interact`).waitFor({ timeout: 20000 })
      if (c.touch) await bringToFanFocus(p, card)
      await c.press(card)
      // A finger's press opens its card view, the play its one row.
      if (c.touch) await c.press(p.locator('[data-card-sheet] .card-sheet__action').first())
      await c.until('the engine to ask where', async () => Object.values((await c.engine.get()).question ?? {}).some((q) => q.tag === 'ChooseOne') || 'not yet')
      const study = p.locator('.scene-location.location--can-interact').first()
      await study.waitFor({ timeout: 20000 })
      await c.press(study)
      await c.until('both hit at once, by Roland', async () => {
        const v = await seen(c)
        return v.every((x) => x.boardHits >= 2 && x.ribbon.includes('뱅크스 →')) || JSON.stringify(v)
      }, 30000)
      await c.shot('event-volley', ['daisy'])
      return JSON.stringify(await seen(c))
    },
  },
]
