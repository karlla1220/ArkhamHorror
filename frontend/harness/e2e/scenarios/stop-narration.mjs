// The stop button in the game bar (Game.vue `.stop-narration`): there while the voice reads,
// over the board (the fronts, read with no screen of their own) and over the act spotlight.
// /tts answers long silence, so a reading lasts until it is stopped.
import { surface, everyWindow } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

export async function setup({ engine, debug }) {
  for (const i of ['c01001', 'c01002', 'c01005']) await engine.raw(debug.investigatorTokens(i, 'Clue', 2))
}

const said = {}
const objective = (p) => p.locator('.reaction-stack-panel .wide-tile--tone-objective', { hasText: '갇히다' })
const stop = (c, n) => c.page(n).locator('.game-bar .stop-narration')
const bar = (c, n) => c.page(n).locator('.game-bar button:not(.stop-narration)').evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().x)).join())

const reading = (c, names) => c.until('the stop button', async () => {
  const counts = await Promise.all(names.map((n) => stop(c, n).count()))
  return counts.every((k) => k === 1) || counts.join()
}, 40000)

async function press(c, n) {
  const [before, requests] = [await bar(c, n), said[n].length]
  await stop(c, n).click() // Playwright refuses a covered button
  await c.until(`${n}'s button gone`, async () => (await stop(c, n).count()) === 0 || 'still there')
  if ((await bar(c, n)) !== before) throw new Error(`${n}: the bar moved, ${before} → ${await bar(c, n)}`)
  await c.page(n).waitForTimeout(1500)
  if (await stop(c, n).count() || said[n].length !== requests) throw new Error(`${n}: reads on after the stop`)
}

export const steps = [
  {
    name: 'the fronts are read over the board → every window has the button',
    shot: 'board',
    run: async (c) => {
      for (const n of c.names) {
        said[n] = []
        await c.page(n).route('**/tts', (r) => {
          said[n].push(JSON.parse(r.request().postData()).input)
          return r.fulfill({ status: 200, body: Buffer.alloc(24000 * 2 * 60) })
        })
        // On a cold dev server the board is up before its card data, which the reload would then differ by.
        await c.page(n).locator('.stb-card-pill__title', { hasText: '무슨 일이야' }).waitFor()
        await c.reloadSame(n)
      }
      await reading(c, c.names)
    },
  },
  {
    name: 'Roland stops his: it is gone, the bar does not move, the others read on',
    shot: 'stopped',
    run: async (c) => {
      await press(c, 'roland')
      await reading(c, ['daisy', 'wendy'])
    },
  },
  {
    name: "the act advances → its back is read again for Roland, the button above the spotlight",
    shot: 'spotlight',
    run: async (c) => {
      await c.answer('daisy', objective)
      await everyWindow(c, 'the act spotlight', (s) => surface(s, 'agendaAct'), 30000)
      await reading(c, c.names)
    },
  },
  {
    name: 'stopped there, the spotlight stays and is not read again',
    run: async (c) => {
      await press(c, 'roland')
      await everyWindow(c, 'the act spotlight', (s) => surface(s, 'agendaAct'))
    },
  },
]
