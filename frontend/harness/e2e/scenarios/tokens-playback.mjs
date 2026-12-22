// Chaos tokens revealed outside a test, with nothing to answer: every seat sees them played
// (재생 모달), the tokens in the card's place, and the log keeps the row.
export const fixture = 'gathering-3p.json'
const ROLAND = 'c01001'
export async function setup({ engine, debug }) {
  await engine.raw(debug.forceTokens(['Zero', 'MinusOne']))
}
export const steps = [
  {
    name: 'Roland reveals two tokens outside a test → every seat plays them, then the board is free again',
    run: async (c) => {
      await c.decides('roland')
      const shown = c.names.map((n) => c.page(n).locator('.action-announcer__tokens').waitFor({ timeout: 20000 }).then(async () => {
        await c.sleep(400)
        await c.page(n).screenshot({ path: `${c.outDir}/tokens-${n}.png` })
        return c.page(n).locator('.action-announcer__tokens img').count()
      }))
      await c.engine.raw({
        tag: 'ChaosBagMessage',
        contents: { tag: 'RequestChaosTokens_', contents: [{ tag: 'InvestigatorSource', contents: ROLAND }, ROLAND, { tag: 'Reveal', contents: 2 }, 'SetAside'] },
      })
      const counts = await Promise.all(shown)
      if (counts.some((n) => n !== 2)) throw new Error(`tokens played: ${counts}`)
      await c.until('played out', async () => (await Promise.all(c.names.map((n) => c.page(n).locator('.action-announcer').count()))).every((n) => n === 0), 15000)
      await c.decides('roland')
    },
  },
]
