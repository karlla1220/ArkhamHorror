// The enlarged card of a card in play wears what is on it (CardBadges): the preview a mouse gets,
// the card view a finger gets. Roland has Beat Cop hurt, an exhausted .45 and Ghoul Priest engaged;
// his study has clues and a raised shroud.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const COP = id(971), GUN = id(972), PRIEST = id(973)
const to = (tag, contents) => ({ tag, contents })
const on = {}

export async function setup({ engine, debug }) {
  for (const [card, code] of [[COP, '01018'], [GUN, '01016'], [PRIEST, '01116']]) {
    await engine.raw(debug.createCard(card, code))
    await engine.raw(debug.placeCard('c01001', card))
  }
  const g = await engine.get()
  const of = (table, card) => Object.values(table).find((e) => e.cardId === card).id
  Object.assign(on, { cop: of(g.assets, COP), gun: of(g.assets, GUN), priest: of(g.enemies, PRIEST), place: Object.keys(g.locations)[0] })
  const put = (target, token, n) => engine.raw({ tag: 'TokenMessage', contents: { tag: 'PlaceTokens_', contents: [{ tag: 'GameSource' }, target, token, n] } })
  const raise = (target, type) => engine.raw({
    tag: 'CreateWindowModifierEffect',
    contents: [{ tag: 'EffectGameWindow' }, { tag: 'EffectModifiers', contents: [{ source: { tag: 'GameSource' }, type, activeDuringSetup: false, card: null }] }, { tag: 'GameSource' }, target],
  })
  await put(to('AssetTarget', on.cop), 'Damage', 1)
  await put(to('AssetTarget', on.cop), 'Horror', 1)
  await raise(to('AssetTarget', on.cop), to('HealthModifier', 1))
  await engine.raw(to('Exhaust', to('AssetTarget', on.gun)))
  await put(to('EnemyTarget', on.priest), 'Damage', 4)
  await put(to('EnemyTarget', on.priest), 'Doom', 1)
  await raise(to('EnemyTarget', on.priest), to('EnemyFight', 1))
  await raise(to('LocationTarget', on.place), to('ShroudModifier', 2))
}

// What the enlarged card wears: the numbers over its print, then the cluster's, in order.
const worn = (p) => p.evaluate(() => {
  const box = document.querySelector('[data-card-sheet] .card-badges, .card-overlay .card-badges')
  if (!box) return null
  const text = (s) => [...box.querySelectorAll(s)].map((e) => e.textContent.trim())
  const card = box.getBoundingClientRect()
  const inside = [...box.querySelectorAll('.card-badge, .card-badges__stamp')].every((e) => {
    const r = e.getBoundingClientRect()
    return r.left >= card.left - 1 && r.right <= card.right + 1 && r.top >= card.top - 1 && r.bottom <= card.bottom + 1
  })
  return { print: text('.scene-location-disc b, .card-badges__print b'), stamp: text('.card-badges__stamp'), cluster: text('.card-badges__cluster .card-badge b'), inside }
})

async function read(c, name) {
  const p = c.page('roland')
  const tile = p.locator(`.hud-tile[data-entity-id="${on[name]}"]`).first()
  let target = name === 'place' ? p.locator(`.scene-location[data-id="${on.place}"]`).first() : tile
  if (!c.touch) {
    await p.mouse.move(5, 5)
    await p.waitForSelector('.card-overlay', { state: 'hidden' })
    const b = await (name === 'place' ? target : target.locator('.hud-slot-cell')).boundingBox()
    await p.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.4)
    await p.waitForSelector('.card-overlay .card-svg')
  } else {
    if (c.phone && (name === 'cop' || name === 'gun')) await c.press(p.locator('.hud-phone-toggle').first())
    // A tile by its art: a wide one (a tablet's enemy) has a modifier pip in its middle.
    if (name === 'place') await c.press(target)
    else await target.tap({ position: { x: 24, y: 12 } })
    // A place with something to do opens its target sheet; its picture there opens the card view.
    await p.waitForSelector('[data-card-sheet], .ctb__thumb')
    if (!(await p.locator('[data-card-sheet]').count())) await c.press(p.locator('.ctb__thumb').first())
    await p.waitForSelector('[data-card-sheet]')
  }
  await c.sleep(600) // the preview fades in; a screenshot of it
  const w = await worn(p)
  await p.screenshot({ path: `${c.outDir}/${name}.png` })
  if (c.touch) {
    await c.press(p.locator('.card-sheet__close').last())
    if (await p.locator('.cancel-btn').count()) await c.press(p.locator('.cancel-btn').first())
    if (c.phone && (name === 'cop' || name === 'gun')) await c.press(p.locator('.hud-phone-toggle').first())
    await c.sleep(400)
  }
  return w
}

// The number a card's meters give: what is left, or (the setting 피해·공포 표시) what it took.
async function expectAll(c, taken = false) {
  const g = await c.engine.get()
  const place = g.locations[on.place]
  const clues = place.tokens.find(([t]) => t === 'Clue')?.[1] ?? 0
  const want = {
    cop: { print: [taken ? '1/3' : '2/3', '1/2'], stamp: [], cluster: [], inside: true },
    gun: { print: [], stamp: ['소진'], cluster: ['4'], inside: true },
    priest: { print: [], stamp: [], cluster: [taken ? '4/15' : '11/15', '1', '5'], inside: true },
    place: { print: [`${place.modifiedShroud}`, `${clues}`], stamp: [], cluster: [], inside: true },
  }
  for (const [name, w] of Object.entries(want)) {
    const got = JSON.stringify(await read(c, name))
    if (got !== JSON.stringify(w)) throw new Error(`${name}: ${got}, not ${JSON.stringify(w)}`)
  }
  return `shroud ${place.modifiedShroud}, clues ${clues}`
}

// The HUD's health and sanity, with either setting: the two tokens in one box each (tokens.css), never
// squeezed, and on a phone's narrow row, four seats' worth of portraits included, clear of the clue token.
async function expectFit(p, mode) {
  for (const seats of [null, '84px']) {
    const fit = await p.evaluate((seats) => {
      const column = document.querySelector('.left-hud-column')
      if (seats) column.style.setProperty('--hud-seats-w', seats)
      // The clue by its token: its button is a little larger than what is drawn.
      const [health, sanity, clue] = ['--health', '--sanity', '--clue img'].map((k) => document.querySelector(`.hud-foot__item${k}`).getBoundingClientRect())
      const [a, b] = ['health', 'sanity'].map((k) => document.querySelector(`.hud-foot__item--${k} img`).getBoundingClientRect())
      const apart = (x, y) => x.right <= y.left || y.right <= x.left || x.bottom <= y.top
      const fits = {
        clear: Math.round((clue.left - sanity.right) * 10) / 10,
        apart: apart(health, sanity) && apart(sanity, clue) && apart(health, clue),
        box: Math.abs(a.width - b.width) < 0.1 && Math.abs(a.height - b.height) < 0.1 && Math.abs(a.width / a.height - 236 / 229) < 0.02,
      }
      if (seats) column.style.removeProperty('--hud-seats-w')
      return fits
    }, seats)
    if (!fit.apart || !fit.box) throw new Error(`the HUD's health and sanity (${mode}, ${seats ?? 'its own seats'}): ${JSON.stringify(fit)}`)
  }
}

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  { name: 'Each enlarged card wears what is on it', run: (c) => expectAll(c) },
  {
    name: 'The same after a reload',
    run: async (c) => {
      const p = c.page('roland')
      await p.reload()
      await p.waitForSelector('.game-main')
      await c.sleep(1500)
      return expectAll(c)
    },
  },
  {
    name: 'At the largest preview size',
    run: async (c) => {
      if (c.touch) return 'skipped: a hover preview needs a mouse'
      const p = c.page('roland')
      await p.evaluate(() => localStorage.setItem('arkhamCardOverlaySize', 'huge'))
      await p.reload()
      await p.waitForSelector('.game-main')
      await c.sleep(1500)
      return expectAll(c)
    },
  },
  {
    name: 'Set to what was taken (피해·공포 표시): the enlarged cards and the HUD read so, the map does not, and a reload keeps it',
    run: async (c) => {
      const p = c.page('roland')
      const hud = () => p.evaluate((priest) => {
        const text = (s) => [...document.querySelectorAll(s)].map((e) => e.innerText.replace(/\s/g, ''))
        return JSON.stringify({
          roland: text('.hud-foot__item--health, .hud-foot__item--sanity'),
          priest: text(`.hud-tile[data-entity-id="${priest}"] .hud-slot-cell__meter--health`).slice(0, 1),
          map: text('.scene-stats__n--health'),
        })
      }, on.priest)
      const before = await hud()
      await expectFit(p, 'left')
      await p.locator('button', { hasText: '설정 보기' }).first().evaluate((b) => b.click())
      await p.locator('label[for="opt-showDamageTaken-on"]').click()
      await p.screenshot({ path: `${c.outDir}/setting.png` })
      await p.reload()
      await p.waitForSelector('.game-main')
      await c.sleep(1500)
      const after = await hud()
      await p.screenshot({ path: `${c.outDir}/taken.png` })
      const wantBefore = { roland: c.phone ? ['9', '5'] : ['9/9', '5/5'], priest: ['11/15'], map: ['11'] }
      const want = { roland: ['0/9', '0/5'], priest: ['4/15'], map: ['11'] }
      if (before !== JSON.stringify(wantBefore)) throw new Error(`the HUD before: ${before}`)
      if (after !== JSON.stringify(want)) throw new Error(`the HUD after: ${after}`)
      await expectFit(p, 'taken')
      return expectAll(c, true)
    },
  },
]
