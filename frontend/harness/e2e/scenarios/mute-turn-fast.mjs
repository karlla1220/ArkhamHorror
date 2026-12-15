// The cards that made muting worth building: Working a Hunch and Mind over Matter ("Fast. Play
// during your turn") are offered in every window that opens on the player's turn, so one
// investigation stops twice for them (the window after the action is chosen, and the one after
// the token) with nothing else to decide. Roland holds both, muted, and investigates once
// (forced 0): both windows pass without a click, one toast names both cards (not one toast per
// pass; its 되돌리기 gone once he answers anything else), and his action window comes back
// still offering both to play.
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

// A window offering one of the two with a skip, and nothing to decide besides.
const turnFastWindow = (q) => {
  const s = JSON.stringify(q ?? {})
  return s.includes('SkipTriggersButton') && (s.includes(HUNCH) || s.includes(MIND)) && !s.includes('StartSkillTestButton')
}

export const steps = [
  {
    name: 'one investigation: both "during your turn" windows pass on their own, one toast names both',
    run: async (c) => {
      const p = c.page('roland')
      const pid = (await c.engine.get()).investigators.c01001.playerId
      let windows = 0
      let last = false
      let on = true
      const poll = (async () => {
        while (on) {
          const now = turnFastWindow((await c.engine.get()).question?.[pid])
          if (now && !last) windows++
          last = now
          await c.sleep(40)
        }
      })()
      await c.sleep(800)
      await investigate(c, 'roland')
      // Only the test's own buttons are pressed: draw, then apply the results. Never a skip.
      // The window before the token passed with a 되돌리기 (the draw, an answer, takes it away:
      // checked at the end, after the results are applied).
      await c.until('the pre-token pass toast with 되돌리기', async () => ((await p.locator('.muted-skip-toast__undo').count()) ? true : 'no button'), 15000)
      await c.sleep(1200) // a player's pace: a draw within a second of the test showing reads as a flicker to the recorder
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      const toast = p.locator('.muted-skip-toast')
      await c.until('the results to apply and his turn to come back', async () => {
        await p.locator('.skill-test-focus-wrapper .fs-primary', { hasText: '결과 적용' }).first().click({ timeout: 200 }).catch(() => {})
        const q = (await c.engine.get()).question?.[pid]
        return JSON.stringify(q ?? {}).includes('EndTurnButton') || 'not yet'
      }, 30000)
      on = false
      await poll
      const toasts = await toast.count()
      const text = toasts ? await toast.first().innerText() : ''
      await p.screenshot({ path: `${c.outDir}/toast.png` })
      if (toasts !== 1) throw new Error(`${toasts} pass toasts (one expected): ${text}`)
      if (await toast.locator('.muted-skip-toast__undo').count()) throw new Error('되돌리기 still offered after his own answers')
      for (const name of ['직감에 따라 움직이다', '정신력에 달린 문제']) if (!text.includes(name)) throw new Error(`the toast does not name ${name}: ${text}`)
      return `${windows} window(s) passed; toast: ${text.replace(/\s+/g, ' ')}`
    },
  },
  {
    name: 'his action window still offers both cards to play',
    run: async (c) => {
      const pid = (await c.engine.get()).investigators.c01001.playerId
      const q = JSON.stringify((await c.engine.get()).question?.[pid] ?? {})
      if (!q.includes('EndTurnButton') || !q.includes(HUNCH) || !q.includes(MIND)) throw new Error('the action window lacks a muted card')
      return 'both playable from his own action window'
    },
  },
]
