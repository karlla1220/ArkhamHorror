// A mark that only explains itself opens on a finger's press as on a mouse's hover, and a press
// outside closes it: an extra action (Leo De Luca) and a chaos token treated as another (Corn Husk
// Doll). The press stays on the mark: it does not open what stands under it.
import { id, everyWindow, surface, investigate } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const LEO = id(71)
const DOLL = id(72)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(LEO, '01048'), debug.placeCard('c01001', LEO),
    debug.createCard(DOLL, '10714'), debug.placeCard('c01001', DOLL),
    debug.forceTokens(['Skull']),
  ]) await engine.raw(m)
}

const TIP = '.v-popper--theme-mark-tooltip.v-popper__popper--shown'
// `clear`: an empty spot of the screen to press (or move) away to, as parts of its width and height.
async function explains(c, p, mark, words, clear) {
  await mark.waitFor({ timeout: 20000 })
  const under = () => p.locator('[data-card-sheet], .action-picker-backdrop').count()
  const before = await under()
  if (c.touch) await mark.tap()
  else await mark.hover()
  const said = await c.until(`the mark says ${words}`, async () => {
    const all = await p.locator(TIP).allInnerTexts()
    return all.length === 1 && words.every((w) => all[0].includes(w)) ? all : JSON.stringify(all)
  }, 5000)
  await c.sleep(600) // it stays, the finger gone
  if ((await p.locator(TIP).count()) !== 1) throw new Error('the explanation closed by itself')
  if ((await under()) !== before) throw new Error('the press opened what is under the mark')
  await c.shot(`explains-${words[0]}`, ['roland'])
  const { width, height } = p.viewportSize()
  const [x, y] = [width * clear[0], height * clear[1]]
  if (c.touch) await p.touchscreen.tap(x, y)
  else await p.mouse.move(x, y)
  await c.until('closed by a press outside', async () => (await p.locator(TIP).count()) === 0 || 'still open', 5000)
  return JSON.stringify(said)
}

export const steps = [
  {
    name: "Leo De Luca's extra action says whose it is",
    run: async (c) => {
      const p = c.page('roland')
      if (c.phone) await c.press(p.locator('.hud-phone-toggle').first())
      // A phone: the sheet's own blank, beside the last pile. Wider: the board under the location.
      const clear = c.phone ? [0.85, 0.68] : [0.4, 0.6]
      const note = await explains(c, p, p.locator('.hud-act--extra:visible').first(), ['레오 데 루카', '추가 행동'], clear)
      if (c.phone) await c.press(p.locator('.hud-phone-toggle').first())
      return note
    },
  },
  {
    name: 'a Skull treated as a Cultist says so in the test screen',
    run: async (c) => {
      const p = c.page('roland')
      await investigate(c, 'roland')
      await everyWindow(c, 'the intellect test', (s) => surface(s, 'skillTest'))
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.answer('roland', '.skill-test-focus-wrapper .st-reaction-list .wide-tile')
      return explains(c, p, p.locator('.skill-test-focus-wrapper .treated-as:visible').first(), ['해골', '추종자'], [0.5, 0.75])
    },
  },
]
