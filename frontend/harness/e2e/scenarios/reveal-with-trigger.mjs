// A chaos token revealed outside a test, with a reaction to it: one screen, the reveal, with the
// token, the reaction under it and the skip at its foot. Reported from a real game (The House
// Always Wins: 속임수 on the Cardroom's token): the token stood alone in a window over the one
// that had the reaction, and the eye had to be pressed to reach it. Here a token is requested for
// Wendy (the message a location's ability sends), and her own card reacts to it.
import { surface } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const WENDY = 'c01005'
const request = {
  tag: 'ChaosBagMessage',
  contents: { tag: 'RequestChaosTokens_', contents: [{ tag: 'InvestigatorSource', contents: WENDY }, WENDY, { tag: 'Reveal', contents: 1 }, 'SetAside'] },
}
export async function setup({ engine, debug }) {
  await engine.raw(debug.forceTokens(['MinusOne', 'PlusOne']))
}

const STAGE = '.trigger-window-stage'
const asked = async (c) => {
  const g = await c.engine.get()
  return JSON.stringify(g.question?.[g.investigators[WENDY].playerId] ?? {})
}
const oneScreen = async (c) => {
  const kinds = (await c.read('wendy')).surfaces.map((s) => s.kind)
  return JSON.stringify(kinds) === '["triggers"]' || `on screen: ${kinds.join(' + ') || 'nothing'}`
}
// What a finger or a mouse would hit at its middle is the thing itself: nothing lies over it.
const reachable = (p, sel) =>
  p.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!hit && (el.contains(hit) || hit.contains(el))
  })

export const steps = [
  {
    name: 'the reveal, its token, the reaction and the skip stand on one screen',
    run: async (c) => {
      const p = c.page('wendy')
      await c.engine.raw(request)
      await c.until('one screen', () => oneScreen(c), 15000)
      await c.sleep(600)
      const s = surface(await c.read('wendy'), 'triggers')
      if (s.label !== '혼돈 토큰 공개') throw new Error(`titled ${s.label}`)
      if ((await p.locator(`${STAGE} .token.front`).count()) !== 1) throw new Error('not one token on it')
      for (const sel of [`${STAGE} .ftf-list .wide-tile`, `${STAGE} .skip-trigger-btn`]) {
        if (!(await reachable(p, sel))) throw new Error(`${sel} is under something`)
      }
      await p.screenshot({ path: `${c.outDir}/reveal.png` })
      return 'token, reaction, skip'
    },
  },
  {
    name: 'a reload shows the same screen',
    run: async (c) => {
      await c.reloadSame('wendy')
      const one = await oneScreen(c)
      if (one !== true) throw new Error(one)
      return 'same'
    },
  },
  {
    name: 'the skip passes it without the eye, and the screen goes',
    run: async (c) => {
      await c.answer('wendy', `${STAGE} .skip-trigger-btn`)
      await c.until('nothing asked of Wendy', async () => (await asked(c)) === '{}' || 'still asked', 10000)
      await c.until('the screen gone', async () => (await c.read('wendy')).surfaces.length === 0 || 'still up', 10000)
      return 'passed'
    },
  },
  {
    name: 'a question that names nothing, asked while a token lies revealed, is headed by the reveal',
    run: async (c) => {
      // The Cardroom asks 결과 적용 after its token with no title and no source: the token face up is all that says what it is about.
      const g = await c.engine.get()
      const token = { chaosTokenId: '00000000-0000-4000-8000-000000000777', chaosTokenFace: 'MinusOne', chaosTokenSealed: false, chaosTokenCancelled: false, chaosTokenRevealedBy: WENDY }
      await c.engine.raw({ tag: 'FocusChaosTokens', contents: [token] })
      await c.engine.raw({ tag: 'Ask', contents: [g.investigators[WENDY].playerId, { tag: 'ChooseOne', choices: [{ tag: 'Label', label: '$label.applyResults', messages: [] }] }] })
      await c.until('the choice window', async () => {
        const kinds = (await c.read('wendy')).surfaces
        return (kinds.length === 1 && kinds[0].kind === 'choiceWindow') || `on screen: ${JSON.stringify(kinds)}`
      }, 10000)
      const label = surface(await c.read('wendy'), 'choiceWindow').label
      if (label !== '혼돈 토큰 공개') throw new Error(`titled ${label}`)
      return label
    },
  },
]
