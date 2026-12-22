// A card attached to a place or an enemy (a treachery, an event, an asset, a scarlet key, a story) is a strip of its art with its name, as wide as what
// it is on, in every window and after a reload; under an engaged enemy too, where the map drew
// nothing. A finger opens its card view on the strip and just beside it (the map is at half size).
// Its own tokens lie on the strip. Obscuring Fog and Barricade on the Study; Mask of Umôrdhoth and
// Handcuffs on an Agent of the King (a Cultist with no spawn of its own) engaged with Roland, and
// The Eye of Ravens and Package Delivery (a story's back, 88024b: named by the back) on it too.
import { debug } from '../engine.mjs'
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const [AGENT, FOG, MASK, CUFFS] = [id(911), id(912), id(913), id(914)]

export async function setup({ engine }) {
  for (const m of [debug.createCard(AGENT, '03099'), debug.placeCard('c01001', AGENT)]) await engine.raw(m)
}

const strips = (p) => p.evaluate(() => {
  const inside = (a, b) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom
  const width = (el) => Math.round(el.getBoundingClientRect().width)
  return [...document.querySelectorAll('.location-container .attachment')].map((el) => {
    const cluster = el.closest('.character-threat-cluster')
    const host = cluster ? cluster.querySelector('.scene-face') : el.closest('.location-container').querySelector('.card--locations')
    const name = el.querySelector('.attachment-name > span')
    return { name: name.textContent.trim(), on: cluster ? 'engaged' : 'place', off: Math.abs(width(el) - width(host)), art: Math.abs(width(el.querySelector('.attachment-strip')) - width(el)), cut: name.scrollWidth > name.clientWidth, tokens: [...el.querySelectorAll('.poolItem')].map((x) => inside(x.getBoundingClientRect(), el.getBoundingClientRect())) }
  })
})

const allRight = (s) => [['engaged', 4], ['place', 2]].every(([on, n]) => s.filter((x) => x.on === on).length === n) && s.some((x) => x.name === '소포 배달') && s.every((x) => x.name && x.off <= 1 && x.art <= 1 && !x.cut && x.tokens.every(Boolean)) && s.flatMap((x) => x.tokens).length === 1

export const steps = [
  {
    name: 'they are strips as wide as their hosts, named, in every window and after a reload',
    run: async (c) => {
      for (const [card, code] of [[FOG, '01168'], [MASK, '50043']]) {
        for (const m of [debug.createCard(card, code), debug.toEncounterTop(card), debug.drawEncounter('c01001')]) await c.engine.raw(m)
        // Every window shows the card drawn, and closes its own.
        await Promise.all(c.names.map((n) => c.page(n).locator('.crf-backdrop .crf-continue-btn').click({ timeout: 25000 })))
      }
      const g = await c.engine.get()
      const template = Object.values(g.cards).find((x) => x.tag === 'PlayerCard')
      const playerCard = (cardId, code) => ({ ...template, contents: { ...template.contents, id: cardId, cardCode: `c${code}`, originalCardCode: `c${code}`, owner: 'c01001' } })
      const agent = Object.values(g.enemies).find((e) => e.cardCode === 'c03099')
      const fog = Object.values(g.treacheries).find((x) => x.cardCode === 'c01168')
      const encounter = Object.values(g.cards).find((x) => x.tag === 'EncounterCard')
      const encounterCard = (cardId, code) => ({ ...encounter, contents: { ...encounter.contents, id: cardId, cardCode: `c${code}`, originalCardCode: `c${code}` } })
      const onAgent = { tag: 'AttachedToEnemy', contents: agent.id }
      for (const m of [
        { tag: 'CreateScarletKeyAt', contents: [encounterCard(id(917), '09519'), onAgent] },
        debug.createCard(id(918), '88024b'),
        { tag: 'PlaceStory', contents: [encounterCard(id(918), '88024b'), onAgent] },
        { tag: 'CreateAssetAt', contents: [id(915), playerCard(CUFFS, '04265'), onAgent] },
        { tag: 'CreateEventAt', contents: ['c01001', playerCard(id(916), '01038'), { tag: 'AttachedToLocation', contents: fog.placement.contents }] },
        { tag: 'TokenMessage', contents: { tag: 'PlaceTokens_', contents: [{ tag: 'GameSource' }, { tag: 'TreacheryTarget', contents: fog.id }, 'Doom', 1] } },
      ]) await c.engine.raw(m)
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
      // The key's middle, and just under the story's: the last strip there.
      for (const below of [false, true]) {
        const strip = p.locator('.character-threat-cluster .attachment')[below ? 'last' : 'first']()
        const name = (await strip.locator('.attachment-name').innerText()).trim()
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
  {
    name: 'on an asset in the HUD: a thin strip under it, named, with its tokens; a tap opens its card view',
    run: async (c) => {
      const template = Object.values((await c.engine.get()).cards).find((x) => x.tag === 'PlayerCard')
      const card = (cardId, code) => ({ ...template, contents: { ...template.contents, id: cardId, cardCode: `c${code}`, originalCardCode: `c${code}`, owner: 'c01001' } })
      const inPlay = { tag: 'InPlayArea', contents: 'c01001' }
      const [HOLSTER, GUN] = [id(921), id(922)]
      await c.engine.raw({ tag: 'CreateAssetAt', contents: [HOLSTER, card(id(923), '08089'), inPlay] })
      await c.engine.raw({ tag: 'CreateAssetAt', contents: [GUN, card(id(924), '01016'), { tag: 'AttachedToAsset', contents: [HOLSTER, inPlay] }] })
      const p = c.page('roland')
      const strip = p.locator(`.hud-attach-card[data-id="${GUN}"]`)
      // The gun comes with its ammo. A new question closes the phone's sheet, so it is opened once the gun is there.
      await c.until('the gun loaded', async () => (await strip.locator('.poolItem').allTextContents()).map((x) => x.trim()).join() === '4', 15000)
      if (await p.locator('.hud-phone-toggle').isVisible()) await c.press(p.locator('.hud-phone-toggle'))
      const name = (await strip.locator('.hud-attach-card__name').innerText()).trim()
      const seen = await c.until('a strip as wide as its tile', () => strip.evaluate((el) => {
        const [w, host] = [el, el.closest('.hud-tile')].map((x) => x.getBoundingClientRect().width)
        return (w > 0 && host - w < 12 && el.getBoundingClientRect().height) || JSON.stringify({ w, host })
      }), 15000)
      await c.shot('hud')
      if (!c.touch) return `${name}, ${seen}px`
      await strip.tap()
      await c.until(`the card view of ${name}`, async () => (await p.locator('.card-sheet__title').allInnerTexts()).some((x) => x.includes(name)), 4000)
      return `${name}, ${seen}px, opened`
    },
  },
]
