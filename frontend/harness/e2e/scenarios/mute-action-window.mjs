// Muting a card in play from Roland's own action window, where the reaction dock offers its fast
// ability with no skip beside it (End Turn is the action list's). Roland has Forbidden Knowledge
// in play: the dock lists it under 신속 격발 가능 with 🔕▾ alone at its foot; checking it there mutes
// it, the dock drops it, and the engine still offers it (its own card keeps the choice).
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const FK = id(992)
export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(FK, '01058'), debug.placeCard('c01001', FK)]) await engine.raw(m)
}

// The engine stores it under the revised core's code (c01058).
const fkMuted = async (c) =>
  Object.entries((await c.engine.get()).investigators.c01001.settings.perCardSettings ?? {})
    .some(([code, s]) => code.endsWith('01058') && s?.cardOptions?.uiMuted === true)
const fkOffered = async (c) => {
  const g = await c.engine.get()
  return /"cardCode":"c?01058"/.test(JSON.stringify(g.question?.[g.investigators.c01001.playerId] ?? {}))
}

export const steps = [
  {
    name: 'the dock offers Forbidden Knowledge with 🔕▾ and no skip; muting it there drops it from the dock only',
    run: async (c) => {
      const p = c.page('roland')
      const tile = p.locator('.reaction-stack-panel .wide-tile--tone-fast')
      await c.until('Forbidden Knowledge in the dock', async () => ((await tile.count()) ? true : 'no tile'), 15000)
      if (await p.locator('.reaction-stack-panel .skip-trigger-btn').count()) throw new Error('a skip in an action window')
      await p.screenshot({ path: `${c.outDir}/before.png` })
      await c.press(p.locator('.reaction-stack-panel .mute-skip-btn').first())
      const row = p.locator('.mute-list .mute-row', { hasText: '금단의 지식' })
      await c.until('the menu names it', async () => ((await row.count()) ? true : 'no row'), 5000)
      await c.press(row)
      await c.until('muted in the engine', async () => ((await fkMuted(c)) ? true : 'not yet'), 10000)
      await c.until('gone from the dock', async () => ((await tile.count()) === 0 ? true : 'still listed'), 5000)
      await p.keyboard.press('Escape')
      await p.screenshot({ path: `${c.outDir}/after.png` })
      if (!(await fkOffered(c))) throw new Error('the engine no longer offers it')
      return 'muted from the dock; the dock is clear, the engine still offers it'
    },
  },
]
