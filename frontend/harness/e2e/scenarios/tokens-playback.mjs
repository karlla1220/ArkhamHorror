// Chaos tokens revealed outside a test come by the slot reel, big in the middle, on every seat; the
// line that names them (and the log's row) says nothing until the last has stopped.
import { id } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const ROLAND = 'c01001'
const RHAPSODY = id(81)
const DECK = { tag: 'InvestigatorDeck', contents: ROLAND }
export async function setup({ engine }) {
  await engine.raw(debug.createCard(RHAPSODY, '02013'))
  await engine.raw({ tag: 'DebugMoveCard', contents: [RHAPSODY, { tag: 'DebugCardDeck', contents: [DECK, 'DebugDeckTop'] }] })
}
const request = (strategy) => ({
  tag: 'ChaosBagMessage',
  contents: { tag: 'RequestChaosTokens_', contents: [{ tag: 'InvestigatorSource', contents: ROLAND }, ROLAND, strategy, 'SetAside'] },
})

// Each seat's reel from its start to its landing: turning, untold and with no question; then told.
const reels = (c, name, n, told = true) =>
  Promise.all(c.names.map(async (seat) => {
    const p = c.page(seat)
    await p.locator('.token-reels .st-disc__strip img').first().waitFor({ state: 'attached', timeout: 20000 })
    await c.sleep(500)
    await p.screenshot({ path: `${c.outDir}/${name}-${seat}-turning.png` })
    const at = await p.evaluate(() => ({
      discs: document.querySelectorAll('.token-reels__disc').length,
      stages: document.querySelectorAll('.fs').length,
      told: getComputedStyle(document.querySelector('.action-announcer__sentence')).visibility,
      covered: document.querySelectorAll('.log-entry--unrevealed').length,
      mirror: document.querySelectorAll('.turn-indicator__mirror').length,
      wide: document.querySelector('.token-reels').getBoundingClientRect().width <= innerWidth,
    }))
    if (at.discs !== n || at.stages !== 0 || at.mirror !== 0 || at.told !== 'hidden' || !at.wide) throw new Error(`${name} ${seat} turning: ${JSON.stringify(at)}`)
    // Read in the page the moment it lands: the scene is gone a second later.
    const landed = await (await p.waitForFunction(() => {
      const line = document.querySelector('.action-announcer__sentence')
      if (!line || !document.querySelector('.token-reels') || document.querySelector('.token-reels .st-disc__strip') || getComputedStyle(line).visibility !== 'visible') return null
      return { named: line.querySelectorAll('img.log-token').length, covered: document.querySelectorAll('.log-entry--unrevealed').length }
    }, null, { timeout: 8000 })).jsonValue()
    await p.screenshot({ path: `${c.outDir}/${name}-${seat}-landed.png` })
    if (landed.named !== (told ? n : 0) || landed.covered !== 0) throw new Error(`${name} ${seat} landed: ${JSON.stringify(landed)}`)
  }))
const boardFree = (c) =>
  c.until('played out', async () => (await Promise.all(c.names.map((n) => c.page(n).locator('.action-announcer').count()))).every((n) => n === 0), 15000)

export const steps = [
  {
    name: 'two tokens, nothing to answer → the reel on every seat, then the board is free',
    run: async (c) => {
      await c.decides('roland')
      await c.engine.raw(debug.forceTokens(['Zero', 'MinusOne']))
      const seen = reels(c, 'plain', 2)
      await c.engine.raw(request({ tag: 'Reveal', contents: 2 }))
      await seen
      await boardFree(c)
      await c.decides('roland')
    },
  },
  {
    name: 'one of three kept → the reel before the choice, on every seat; the kept one is told in the small panel, no second reel',
    run: async (c) => {
      await c.engine.raw(debug.forceTokens(['Skull', 'Zero', 'MinusOne']))
      const seen = reels(c, 'pick', 3, false)
      await c.engine.raw(request({ tag: 'RevealAndChoose', contents: [3, 1] }))
      await seen
      const p = c.page('roland')
      const token = p.locator('.fs .active-token').first()
      await token.waitFor({ timeout: 8000 })
      await p.screenshot({ path: `${c.outDir}/pick-roland-asked.png` })
      const told = Promise.all(c.names.map((n) => c.page(n).locator('.action-announcer__tokens').waitFor({ timeout: 15000 })))
      const again = Promise.all(c.names.map((n) => c.page(n).locator('.token-reels').waitFor({ timeout: 5000 }).then(() => true, () => false)))
      await token.click()
      const ok = p.locator('.fs .fs-primary')
      await told
      if ((await again).some(Boolean)) throw new Error('the kept token spun again')
      await boardFree(c)
      if (await ok.count()) throw new Error('still asked')
    },
  },
  {
    name: 'Final Rhapsody: five, then what it asks, with the tokens already standing; the same after a reload, with no reel',
    run: async (c) => {
      await c.decides('roland')
      await c.engine.raw(debug.forceTokens(['Skull', 'Zero', 'MinusOne', 'Skull', 'PlusOne']))
      const seen = reels(c, 'ask', 5)
      const m = debug.drawEncounter(ROLAND)
      let on = true
      const read = (async () => {
        while (on) {
          for (const n of c.names) {
            const b = c.page(n).locator('.crf-backdrop .crf-continue-btn')
            if (await b.count()) await b.first().click({ timeout: 1500 }).catch(() => {})
          }
          await c.sleep(150)
        }
      })()
      await c.engine.raw({ ...m, contents: [ROLAND, { ...m.contents[1], cardDrawDeck: DECK }] })
      await seen.finally(() => (on = false))
      await read
      const p = c.page('roland')
      const asked = async (shot) => {
        await p.locator('.fs .token-container--still').first().waitFor({ timeout: 15000 })
        await p.screenshot({ path: `${c.outDir}/ask-roland-${shot}.png` })
        const n = await p.locator('.fs .token-container--still').count()
        if (n !== 5) throw new Error(`${shot}: ${n} tokens on the question`)
      }
      await asked('asked')
      await p.reload()
      await asked('reloaded')
      if (await p.locator('.token-reels').count()) throw new Error('a reload spun the reel')
    },
  },
]
