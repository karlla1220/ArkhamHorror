// A card hidden by hand from its HUD tile goes into the Hidden stack, survives a
// reload, and comes back out from the stack's popover. Roland gets Guard Dog in play.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const DOG = id(961)
export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(DOG, '01021'), debug.placeCard('c01001', DOG)]) await engine.raw(m)
}

const tile = (p) => p.locator('.hud-tile', { hasText: '경비견' }).first()
const stack = (p) => p.locator('.investigator-hud-dock .cards-under-indicator')

export const steps = [
  {
    name: 'hide Guard Dog from its tile',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('Guard Dog tile', async () => ((await tile(p).count()) ? true : 'no tile'), 15000)
      if (c.touch) {
        // A phone keeps the assets in the portrait's sheet.
        await c.press(p.locator('.hud-phone-toggle').first())
        await c.until('sheet open', async () => ((await tile(p).isVisible()) ? true : 'tile not shown'), 5000)
        await p.screenshot({ path: `${c.outDir}/sheet-open.png` })
        await c.press(tile(p))
        await c.until('card view', async () => ((await p.locator('[data-card-sheet]').count()) ? true : 'no sheet'), 3000)
        await p.screenshot({ path: `${c.outDir}/sheet.png` })
        await c.press(p.locator('.card-sheet__action', { hasText: '숨김 더미로' }))
      } else {
        await tile(p).hover()
        await p.screenshot({ path: `${c.outDir}/hover.png` })
        await p.locator('.hud-slot-cell__hide').first().click()
      }
      await c.until('tile gone, stack shown', async () =>
        (await tile(p).count()) === 0 && (await stack(p).count()) > 0 ? true : 'still a tile', 5000)
      await p.screenshot({ path: `${c.outDir}/hidden.png` })
      await p.reload()
      if (c.touch) {
        await c.press(p.locator('.hud-phone-toggle').first())
        await c.sleep(600)
      }
      await c.until('still hidden after reload', async () =>
        (await stack(p).count()) > 0 && (await tile(p).count()) === 0 ? true : 'not hidden', 15000)
      return 'hidden, and still hidden after a reload'
    },
  },
  {
    name: 'take it out from the Hidden popover',
    run: async (c) => {
      const p = c.page('roland')
      await c.press(stack(p).first())
      await c.until('take-out button', async () => ((await p.locator('.hud-untuck-btn').count()) ? true : 'no button'), 3000)
      await p.screenshot({ path: `${c.outDir}/popover.png` })
      await c.press(p.locator('.hud-untuck-btn').first())
      await c.until('tile back', async () => ((await tile(p).count()) ? true : 'no tile'), 5000)
      return 'back as a tile'
    },
  },
]
