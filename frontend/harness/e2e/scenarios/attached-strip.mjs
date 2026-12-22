// A treachery attached to a place or an enemy is a strip of its art with its name, as wide as what
// it is on, in every window and after a reload; under an engaged enemy too, where the map drew
// nothing. A finger opens its card view on the strip and just beside it (the map is at half size).
// Obscuring Fog on the Study, Mask of Umôrdhoth on an Agent of the King (a Cultist with no spawn of its own) engaged with Roland.
import { debug } from '../engine.mjs'
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const [AGENT, FOG, MASK] = [id(911), id(912), id(913)]

export async function setup({ engine }) {
  for (const m of [debug.createCard(AGENT, '03099'), debug.placeCard('c01001', AGENT)]) await engine.raw(m)
}

const strips = (p) => p.evaluate(() => {
  const width = (el) => Math.round(el.getBoundingClientRect().width)
  return [...document.querySelectorAll('.location-container .treachery.attached')].map((el) => {
    const cluster = el.closest('.character-threat-cluster')
    const host = cluster ? cluster.querySelector('.scene-face') : el.closest('.location-container').querySelector('.card--locations')
    const name = el.querySelector('.treachery-name > span')
    return { name: name.textContent.trim(), on: cluster ? 'engaged' : 'place', off: Math.abs(width(el) - width(host)), art: Math.abs(width(el.querySelector('img.card')) - width(el)), cut: name.scrollWidth > name.clientWidth }
  })
})

const allRight = (s) => s.length === 2 && ['engaged', 'place'].every((on) => s.some((x) => x.on === on)) && s.every((x) => x.name && x.off <= 1 && x.art <= 1 && !x.cut)

export const steps = [
  {
    name: 'both are strips as wide as their hosts, named, in every window and after a reload',
    run: async (c) => {
      for (const [card, code] of [[FOG, '01168'], [MASK, '50043']]) {
        for (const m of [debug.createCard(card, code), debug.toEncounterTop(card), debug.drawEncounter('c01001')]) await c.engine.raw(m)
        // Every window shows the card drawn, and closes its own.
        await Promise.all(c.names.map((n) => c.page(n).locator('.crf-backdrop .crf-continue-btn').click({ timeout: 25000 })))
      }
      const shown = async (n) => c.until(`${n}'s strips`, async () => { const s = await strips(c.page(n)); return allRight(s) ? s : JSON.stringify(s) }, 20000)
      for (const n of c.names) await shown(n)
      await c.shot('strips')
      await c.reloadSame('roland')
      return JSON.stringify(await shown('roland'))
    },
  },
  {
    name: 'a tap on the strip, or just under it, opens its card view',
    run: async (c) => {
      if (!c.touch) return 'desktop: no fingers, skipped'
      const p = c.page('roland')
      for (const below of [false, true]) {
        const strip = p.locator('.character-threat-cluster .treachery.attached')
        const name = (await strip.locator('.treachery-name').innerText()).trim()
        const b = await strip.boundingBox()
        await p.touchscreen.tap(b.x + b.width / 2, below ? b.y + b.height + 2 : b.y + b.height / 2)
        await c.until(`the card view of ${name}`, async () => {
          const title = await p.locator('.card-sheet__title').allInnerTexts()
          return title.some((x) => x.includes(name)) || JSON.stringify(title)
        }, 4000)
        await c.press(p.locator('.card-sheet__close').first())
        await p.locator('.card-sheet').waitFor({ state: 'detached' })
      }
      return 'opened on it and under it'
    },
  },
]
