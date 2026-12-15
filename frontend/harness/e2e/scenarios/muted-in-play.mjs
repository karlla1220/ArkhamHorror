// A muted card in play is passed the same way as a hand card, and an undo brings its window
// back: the mute is the frontend's own card option, which the engine stores but never reads,
// so the engine still asks and nothing is dropped before an undo could reach it. Roland has
// muted his own investigator card; he defeats a Swarm of Rats, the engine offers his reaction
// ("after you defeat an enemy: discover 1 clue"), and his window passes it with a toast. He
// undoes, and the reaction is his to take this time.
import { id, enemy, fight } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const RATS = id(1001)
export async function setup({ engine, debug }) {
  for (const m of [
    { tag: 'SetCardOption', contents: ['c01001', 'c01001', 'uiMuted', true] },
    debug.forceTokens(['Zero', 'Zero']), // combat 4 vs 1: the rats fall to one attack
  ]) await engine.raw(m)
}

const rolandsQuestion = async (c) => {
  const g = await c.engine.get()
  return g.question?.[g.investigators.c01001.playerId]
}
// His reaction on offer: an ability of his own card in a window with a skip.
const reactionOffered = (q) => {
  const s = JSON.stringify(q ?? {})
  return s.includes('SkipTriggersButton') && s.includes('"AbilityLabel"') && s.includes('InvestigatorSource')
}

export const steps = [
  {
    name: 'Roland defeats the rats: his muted reaction is passed without asking, with a toast',
    run: async (c) => {
      const p = c.page('roland')
      for (const m of [debug.createCard(RATS, '01159'), debug.placeCard('c01001', RATS)]) await c.engine.raw(m)
      await c.until('the rats on the board', async () => (await enemy(c, '01159').catch(() => null)) !== null || 'not yet')
      for (const n of c.names) {
        const go = c.page(n).getByRole('button', { name: /계속/ }).first()
        await go.waitFor({ timeout: 5000 }).then(() => go.click()).catch(() => {})
      }
      await c.sleep(800)
      const asked = []
      let polling = true
      const poll = (async () => { while (polling) { if (reactionOffered(await rolandsQuestion(c))) asked.push(1); await c.sleep(40) } })()
      await fight(c, 'roland', (await enemy(c, '01159')).id)
      // Draw the token, then apply the results: the rats fall as the results apply.
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('the toast', async () => {
        if (await p.locator('.muted-skip-toast, .st-pass-notice').count()) return true
        await p.locator('.skill-test-focus-wrapper .fs-primary', { hasText: '결과 적용' }).first().click({ timeout: 200 }).catch(() => {})
        return 'no toast'
      }, 25000)
      polling = false
      await poll
      return asked.length ? 'the engine offered the reaction; the window passed it' : 'passed'
    },
  },
  {
    name: 'Roland undoes: the reaction window is back and waits for him',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('the playback to end', async () => !(await c.read('roland')).playback || 'playing', 15000)
      await c.sleep(1200)
      const before = (await c.engine.get()).scenarioSteps
      const box = await p.getByRole('button', { name: '되돌리기' }).first().boundingBox()
      await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await p.locator('.menu-items button', { hasText: '되돌리기' }).first().click()
      await c.until('the reaction back', async () => (reactionOffered(await rolandsQuestion(c)) ? true : 'not yet'), 10000)
      if ((await c.engine.get()).scenarioSteps >= before) throw new Error('no undo reached the engine')
      await c.sleep(3000)
      if (!reactionOffered(await rolandsQuestion(c))) throw new Error('the reaction was passed again after the undo')
      await p.screenshot({ path: `${c.outDir}/after-undo.png` })
      return 'the reaction waits for Roland'
    },
  },
]
