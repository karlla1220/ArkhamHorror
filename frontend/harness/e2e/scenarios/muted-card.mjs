// A muted hand card (🔕, the frontend's uiMuted card option) is passed without asking, and an undo
// brings the window back to be answered by hand. Roland holds Lucky! and has muted it; his
// Grasping Hands test fails by 2, so the engine offers Lucky! in its "would fail" window.
// His window passes it on its own (the test screen says so above its buttons) and the test
// fails; he presses 되돌려서 고르기 there, and the
// same window is his to answer this time: the redo the backend now offers says the table was
// undone (every device reads it), and the passing waits until the next answer spends it.
import { id, surface, everyWindow } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const LUCKY = id(981)
const HANDS = id(982)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(LUCKY, '01080'),
    debug.toHand(LUCKY, 'c01001'),
    { tag: 'SetCardOption', contents: ['c01001', 'c01080', 'uiMuted', true] }, // the frontend's own mute (MUTE_OPTION)
    debug.createCard(HANDS, '01162'),
    debug.forceTokens(['MinusOne']), // agility 2 - 1 vs 3: fails by 2, which Lucky! (+2) would save
    debug.placeCard('c01001', HANDS),
  ]) await engine.raw(m)
}

// The revealed tokens of the open test, by id and face: the same string means nothing was redrawn.
const tokensOf = (g) => JSON.stringify((g.skillTest?.revealedChaosTokens ?? []).map((t) => [t.chaosTokenId, t.chaosTokenFace]))
let tokensBefore = null
const luckyOffered = (q) =>
  JSON.stringify(q ?? {}).includes('SkipTriggersButton') && JSON.stringify(q ?? {}).includes(LUCKY)
const rolandsQuestion = async (c) => {
  const g = await c.engine.get()
  const pid = Object.values(g.investigators).find((i) => i.id === 'c01001').playerId
  return g.question?.[pid]
}

export const steps = [
  {
    name: 'the test fails by 2: the Lucky! window is passed without asking, with a toast',
    run: async (c) => {
      await everyWindow(c, 'the agility test', (s) => surface(s, 'skillTest'))
      const p = c.page('roland')
      const seen = { offered: false, asked: [] }
      const watch = (async () => {
        for (let i = 0; i < 200 && !seen.offered; i++) {
          const q = await rolandsQuestion(c)
          const tags = JSON.stringify(q ?? null).match(/"tag":"[A-Za-z]+"/g)?.join(' ') ?? 'none'
          if (seen.asked.at(-1) !== tags) seen.asked.push(tags)
          if (luckyOffered(q)) seen.offered = true
          await c.sleep(50)
        }
      })()
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('the toast', async () => ((await p.locator('.st-pass-notice').count()) ? true : `no toast; asked: ${seen.asked.join(' || ').slice(0, 1500)}`), 15000)
      await c.sleep(600) // past the toast's fade-in
      await p.screenshot({ path: `${c.outDir}/toast.png` })
      await everyWindow(c, 'the failure stamp', (s) => s.testResult === 'failure')
      await watch
      return seen.offered ? 'the engine offered Lucky!; the window passed it' : 'passed (the offer was too quick to read)'
    },
  },
  {
    name: 'Roland undoes: the Lucky! window is back and stays for him to answer',
    run: async (c) => {
      const p = c.page('roland')
      // Let the failure settle first: an undo right on top of it reads as a flicker to the recorder.
      await c.until('the playback to end', async () => !(await c.read('roland')).playback || 'playing', 15000)
      await c.sleep(1200)
      const before = (await c.engine.get()).scenarioSteps
      tokensBefore = tokensOf(await c.engine.get())
      // The test screen's own 되돌려서 고르기 (there while the pass is the last answer).
      await c.press(p.locator('.st-pass-notice__undo').first())
      // Polled fast: a pass sent right after the undo would lift the step back up between two reads.
      const stepsSeen = [before]
      let polling = true
      const poll = (async () => { while (polling) { const n = (await c.engine.get()).scenarioSteps; if (stepsSeen.at(-1) !== n) stepsSeen.push(n); await c.sleep(30) } })()
      await c.until('the undo to reach the engine', async () => stepsSeen.some((n) => n < before) || `not yet: ${stepsSeen.join(',')}`)
      polling = false
      await poll
      await c.until('the Lucky! window back', async () => (luckyOffered(await rolandsQuestion(c)) ? true : 'not yet'), 10000)
      await c.sleep(3000) // long enough for a pass to have gone out, if one were sent
      if (!luckyOffered(await rolandsQuestion(c))) throw new Error('the window was passed again after the undo')
      // The window after the token comes back with that same token out: nothing is drawn again.
      const tokensAfter = tokensOf(await c.engine.get())
      if (!tokensBefore || tokensBefore === '[]' || tokensBefore.includes('null') || tokensAfter !== tokensBefore) throw new Error(`the token changed over the undo: ${tokensBefore} -> ${tokensAfter}`)
      await p.screenshot({ path: `${c.outDir}/after-undo.png` })
      return `the window waits for Roland, the same token out (${tokensAfter})`
    },
  },
  {
    name: 'a reload (another device alike) reads the same redo from the backend: the window still waits',
    run: async (c) => {
      const p = c.page('roland')
      await p.reload()
      await c.sleep(4000) // the page is up and settled; a pass would have gone out by now
      if (!luckyOffered(await rolandsQuestion(c))) throw new Error('the window was passed after a reload')
      return 'still waiting after the reload'
    },
  },
  {
    name: 'he plays Lucky! in the window brought back: +2 on that same token turns the failure into a success, nothing redrawn',
    run: async (c) => {
      const p = c.page('roland')
      await c.press(p.locator('.skill-test-focus-wrapper .wide-tile', { hasText: '요행' }).first())
      await c.until('the test a success', async () => {
        const g = await c.engine.get()
        const r = JSON.stringify(g.skillTest?.result ?? g.skillTestResults ?? null)
        return (await c.read('roland')).testResult === 'success' || `not yet: ${r}`
      }, 15000)
      const tokensNow = tokensOf(await c.engine.get())
      if (tokensNow !== tokensBefore) throw new Error(`a token was drawn again: ${tokensBefore} -> ${tokensNow}`)
      await p.screenshot({ path: `${c.outDir}/lucky-played.png` })
      return `success on the same token ${tokensNow}`
    },
  },
]
