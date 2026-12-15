// The cards that made muting worth building: Working a Hunch and Mind over Matter ("Fast. Play
// during your turn") are offered in every window that opens on the player's turn, so one
// investigation stops twice for them (the window after the action is chosen, and the one after
// the token) with nothing else to decide. Roland holds both, muted, and investigates (forced 0).
// The window before the token passes on its own, and the test screen says so above its draw
// with 되돌려서 고르기: taking it back brings that window again with no token drawn yet, so
// recovering a passed card never means having seen the token. He skips it himself, draws and
// applies the results; the window after the token passes too, and his action window comes back
// still offering both cards.
import { id, investigate } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const HUNCH = id(1011)
const MIND = id(1012)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(HUNCH, '01037'), debug.toHand(HUNCH, 'c01001'),
    debug.createCard(MIND, '01036'), debug.toHand(MIND, 'c01001'),
    { tag: 'SetCardOption', contents: ['c01001', 'c01037', 'uiMuted', true] },
    { tag: 'SetCardOption', contents: ['c01001', 'c01036', 'uiMuted', true] },
    debug.forceTokens(['Zero', 'Zero']),
  ]) await engine.raw(m)
}

const rolandsQuestion = async (c) => {
  const g = await c.engine.get()
  return g.question?.[g.investigators.c01001.playerId]
}
// A window offering one of the two with a skip, and nothing to decide besides.
const turnFastWindow = (q) => {
  const s = JSON.stringify(q ?? {})
  return s.includes('SkipTriggersButton') && (s.includes(HUNCH) || s.includes(MIND)) && !s.includes('StartSkillTestButton')
}
const tokenDrawn = async (c) => ((await c.engine.get()).skillTest?.revealedChaosTokens?.length ?? 0) > 0
const notice = (p) => p.locator('.skill-test-focus-wrapper .st-pass-notice')

export const steps = [
  {
    name: 'the window before the token passes on its own; the test screen names both cards above the draw',
    run: async (c) => {
      const p = c.page('roland')
      await c.sleep(800)
      await investigate(c, 'roland')
      await c.until('the pass notice', async () => ((await notice(p).count()) ? true : 'none'), 15000)
      const text = await notice(p).innerText()
      for (const name of ['직감에 따라 움직이다', '정신력에 달린 문제']) if (!text.includes(name)) throw new Error(`the notice does not name ${name}: ${text}`)
      if (await tokenDrawn(c)) throw new Error('a token is out already')
      if (await p.locator('.muted-skip-toast').count()) throw new Error('a toast as well as the notice')
      await c.sleep(600)
      await p.screenshot({ path: `${c.outDir}/notice.png` })
      return text.replace(/\s+/g, ' ')
    },
  },
  {
    name: '되돌려서 고르기 brings that window back with no token drawn, and it waits for him',
    run: async (c) => {
      const p = c.page('roland')
      await c.sleep(1200) // a player's pace: an undo within a second of the screen reads as a flicker to the recorder
      await c.press(notice(p).locator('.st-pass-notice__undo'))
      await c.until('the window back', async () => (turnFastWindow(await rolandsQuestion(c)) ? true : 'not yet'), 10000)
      if (await tokenDrawn(c)) throw new Error('the token is out: taking back went past the draw')
      await c.sleep(2500)
      if (!turnFastWindow(await rolandsQuestion(c))) throw new Error('the window passed again after being taken back')
      await p.screenshot({ path: `${c.outDir}/taken-back.png` })
      return 'back on the window before the token'
    },
  },
  {
    name: 'he skips it himself, draws and applies; the window after the token passes, his turn comes back with both cards',
    run: async (c) => {
      const p = c.page('roland')
      await c.press(p.locator('.skill-test-focus-wrapper .st-footer__skip, .skip-trigger-btn').first())
      await c.until('the draw on offer', async () => ((await p.locator('.skill-test-focus-wrapper .st-primary-btn').count()) ? true : 'not yet'), 10000)
      await c.sleep(1200) // a player's pace: a draw within a second of the test showing reads as a flicker to the recorder
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      if (await notice(p).count()) throw new Error('the notice outlived the draw')
      await c.until('the results applied and his turn back', async () => {
        await p.locator('.skill-test-focus-wrapper .fs-primary', { hasText: '결과 적용' }).first().click({ timeout: 200 }).catch(() => {})
        return JSON.stringify((await rolandsQuestion(c)) ?? {}).includes('EndTurnButton') || 'not yet'
      }, 30000)
      const q = JSON.stringify((await rolandsQuestion(c)) ?? {})
      if (!q.includes(HUNCH) || !q.includes(MIND)) throw new Error('the action window lacks a muted card')
      return 'both playable from his own action window'
    },
  },
]
