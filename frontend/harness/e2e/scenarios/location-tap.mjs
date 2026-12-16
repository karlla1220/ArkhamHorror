// A finger on a place on the map: every tap opens its sheet -- the target sheet (its card as
// words and its choices as rows) when the seat can do something there, else its card view --
// in turn or not, right after the map was dragged, and anywhere on the tile; an unrevealed place
// shows the face it lies on (its back), never the side it hides. Touch devices only (--device phone).
import { id } from '../steps.mjs'
export const fixture = 'gathering-3p.json'
export async function setup() {}

const ATTIC = id(903)
const sheet = (p) => p.locator('[data-card-sheet], .action-picker-backdrop')
const closeSheet = (p) => p.locator('.card-sheet__close, .action-picker-backdrop .cancel-btn').first()
const study = (p) => p.locator('.location-cards .card-frame-inner').first()

// Tap `target`, wait for the card view, read it, close it.
async function sheetOf(c, p, what, target = study(p)) {
  await c.press(target)
  await c.until(`${what}: card view`, async () => ((await sheet(p).count()) ? true : 'no sheet'), 3000)
  const r = await sheet(p).first().evaluate((el) => ({
    img: el.querySelector('.card-sheet__img, .ctb__thumb img')?.getAttribute('src'),
    title: el.querySelector('.card-sheet__title, .fs-title')?.innerText,
    buttons: [...el.querySelectorAll('.card-sheet__action, .wide-tile')].map((b) => b.innerText),
  }))
  await p.screenshot({ path: `${c.outDir}/${what}.png` })
  await c.press(closeSheet(p))
  return r
}

// One finger dragged across the map: the browser scrolls it and sends pointercancel, no click.
async function drag(p, x, y, dx, dy) {
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] })
    await new Promise((r) => setTimeout(r, 20))
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

export const steps = [
  {
    name: 'a tap on a place opens its card view, in turn and out of it',
    run: async (c) => {
      if (!c.touch) return ['desktop: no fingers, skipped']
      await c.sleep(1500)
      const mine = await sheetOf(c, c.page('roland'), 'roland-study')
      const theirs = await sheetOf(c, c.page('daisy'), 'daisy-study')
      if (!mine.buttons.length) throw new Error(`Roland's turn, but his card view has no choice: ${JSON.stringify(mine)}`)
      return [JSON.stringify(mine), JSON.stringify(theirs)]
    },
  },
  {
    name: 'after a finger drags the map, the next tap still opens it',
    run: async (c) => {
      if (!c.touch) return ['desktop: no fingers, skipped']
      const p = c.page('roland')
      const s = await p.locator('.location-cards-scroller').boundingBox()
      await drag(p, s.x + 20, s.y + 20, 60, 40)
      await c.sleep(400)
      return JSON.stringify(await sheetOf(c, p, 'after-drag'))
    },
  },
  {
    name: 'an unrevealed place shows its unrevealed face',
    run: async (c) => {
      if (!c.touch) return ['desktop: no fingers, skipped']
      await c.engine.raw({ tag: 'CreateCard', contents: [ATTIC, '01113'] })
      await c.engine.raw({ tag: 'DebugPlaceCard', contents: ['c01001', ATTIC] })
      const loc = await c.until('the Attic', async () => Object.values((await c.engine.get()).locations).find((l) => l.cardCode === 'c01113') ?? 'not yet')
      if (loc.revealed) throw new Error('the Attic came in revealed')
      const p = c.page('daisy')
      await c.sleep(1500)
      const r = await sheetOf(c, p, 'attic', p.locator(`.card-frame-inner:has([data-id="${loc.id}"])`).first())
      if (!/01113b\./.test(r.img)) throw new Error(`the card view shows the hidden face: ${r.img}`)
      return JSON.stringify(r)
    },
  },
  {
    name: 'every spot of a place opens its card view',
    run: async (c) => {
      if (!c.touch) return ['desktop: no fingers, skipped']
      const p = c.page('daisy')
      const missed = []
      for (const frame of await p.locator('.location-cards .card-frame-inner').all()) {
        await frame.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
        await c.sleep(300)
        const b = await frame.boundingBox()
        for (const fx of [0.15, 0.5, 0.85]) for (const fy of [0.15, 0.5, 0.85]) {
          const x = b.x + b.width * fx, y = b.y + b.height * fy
          const hit = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName}.${[...e.classList].join('.')}` : 'none' }, [x, y])
          await p.touchscreen.tap(x, y)
          let opened = false
          for (let i = 0; i < 10 && !opened; i++) { await c.sleep(100); opened = (await sheet(p).count()) > 0 }
          if (opened) await c.press(closeSheet(p))
          else missed.push(`${fx},${fy} on ${hit}`)
          await c.sleep(350) // past the tap's double-tap window
        }
      }
      if (missed.length) throw new Error(`no card view at: ${missed.join(' | ')}`)
      return ['all spots open it']
    },
  },
]
