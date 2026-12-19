// Where a reaction stands says whether it holds the game. Roland's action window offers Forbidden
// Knowledge's fast ability beside everything else: the reaction dock, and a press on nothing says
// nothing. Daisy's turn begins alone at a place with Lone Wolf: nothing else goes on until it is
// answered, so it stands in the centre; a press elsewhere on the board says what comes first and
// lights the window (its pill once minimised), a drag of the map does not.
import { id, surface, endTurn, everyWindow } from '../steps.mjs'

export const fixture = 'curtain-call-3p.json'
const WOLF = id(950)
const FK = id(951)
export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(WOLF, '02188'), debug.placeCard('c01002', WOLF), debug.createCard(FK, '01058'), debug.placeCard('c01001', FK)]) await engine.raw(m)
  const balcony = Object.values((await engine.get()).locations).find((l) => l.cardCode === 'c03051')
  await engine.raw({ tag: 'PlaceInvestigator', contents: ['c01002', { tag: 'AtLocation', contents: balcony.id }] })
}

// A spot of the map with nothing on it.
const emptySpot = (p) =>
  p.evaluate(() => {
    const r = document.querySelector('.location-cards-container').getBoundingClientRect()
    for (let y = r.top + 20; y < r.bottom - 20; y += 20)
      for (let x = r.left + 20; x < r.right - 20; x += 20) {
        const el = document.elementFromPoint(x, y)
        if (el?.closest('.location-cards-container') && !el.closest('img, button, .location-cell, [class*="card-frame"]') && getComputedStyle(el).cursor !== 'pointer') return { x, y }
      }
    return null
  })
const pressAt = async (c, p, { x, y }) => {
  if (c.touch) await p.touchscreen.tap(x, y)
  else await p.mouse.click(x, y)
}
const hint = (p) => p.locator('.press-hint')
const lit = (p, sel) => p.evaluate((s) => document.querySelector(s)?.getAnimations().some((a) => a.playState === 'running' && !a.animationName && !a.transitionProperty) ?? false, sel)

export const steps = [
  {
    name: "Roland's action window: the fast ability in the dock, no centre window, a press on the bare map says nothing",
    shot: 'dock',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('Forbidden Knowledge in the dock', async () => ((await p.locator('.reaction-stack-panel .wide-tile--tone-fast').count()) ? true : 'no tile'))
      if (await p.locator('.trigger-window-stage').count()) throw new Error('an action window in the centre')
      await pressAt(c, p, await emptySpot(p))
      await c.sleep(200)
      if (await hint(p).count()) throw new Error('a hint in an action window')
    },
  },
  {
    name: "Daisy's turn begins: Lone Wolf in the centre, not in the dock; the same after a reload",
    shot: 'centre',
    run: async (c) => {
      await endTurn(c, 'roland')
      await everyWindow(c, 'the lead choice', (s) => surface(s, 'genericChoice'))
      await c.answer('roland', (p) => p.locator('.gc-backdrop .gc-portrait-tile', { hasText: '데이지' }))
      const p = c.page('daisy')
      await p.locator('.trigger-window-stage .wide-tile', { hasText: '고독한 늑대' }).waitFor()
      if (await p.locator('.reaction-stack-panel').count()) throw new Error('the reaction dock mirrors it')
      await c.reloadSame('daisy')
    },
  },
  {
    name: 'A press elsewhere says what comes first and lights the window; a drag of the map does not; nor does another seat',
    run: async (c) => {
      const p = c.page('daisy')
      const spot = await emptySpot(p)
      if (!c.touch) {
        await p.mouse.move(spot.x, spot.y)
        await p.mouse.down()
        await p.mouse.move(spot.x + 60, spot.y, { steps: 5 })
        await p.mouse.up()
        await c.sleep(200)
        if (await hint(p).count()) throw new Error('a hint after a drag')
        // A hand card she cannot play now, where a player presses first.
        await p.locator('img.card.in-hand:visible').nth(1).click({ timeout: 5000 })
      } else await pressAt(c, p, spot)
      await hint(p).waitFor({ timeout: 3000 })
      const text = (await hint(p).innerText()).trim()
      if (text !== '먼저 반응 격발을 선택하세요') throw new Error(`the hint says "${text}"`)
      if (!(await lit(p, '.trigger-window-stage .fs-column'))) throw new Error('the window did not light')
      await c.sleep(250)
      await p.screenshot({ path: `${c.outDir}/hint.png` })
      await c.until('the hint to go', async () => ((await hint(p).count()) === 0 ? true : 'still there'), 4000)
      const r = c.page('roland')
      await pressAt(c, r, await emptySpot(r))
      await c.sleep(200)
      if (await hint(r).count()) throw new Error('a hint for a seat that is asked nothing')
    },
  },
  {
    name: "Minimised, its pill lights; opened again, the reaction resolves; on her turn Roland's fast ability stands in his dock",
    run: async (c) => {
      const p = c.page('daisy')
      await c.press(p.locator('.trigger-window-stage .fs-dismiss').last())
      await p.locator('.minimized-pill').waitFor()
      await pressAt(c, p, await emptySpot(p))
      await hint(p).waitFor({ timeout: 3000 })
      if (!(await lit(p, '.minimized-pill'))) throw new Error('the pill did not light')
      await p.screenshot({ path: `${c.outDir}/pill.png` })
      await c.press(p.locator('.minimized-pill__btn'))
      await c.answer('daisy', (p) => p.locator('.trigger-window-stage .wide-tile', { hasText: '고독한 늑대' }))
      // Her action window, and Roland's fast ability on her turn: it holds nobody, so it is his dock's.
      const r = c.page('roland')
      await c.until("Roland's dock on her turn", async () => ((await r.locator('.reaction-stack-panel .wide-tile--tone-fast').count()) ? true : 'no tile'))
      if (await r.locator('.trigger-window-stage').count()) throw new Error("another's turn held by a centre window")
      await c.until('no window left', async () => ((await p.locator('.trigger-window-stage').count()) === 0 ? true : 'still up'))
    },
  },
]
