// The choice screen that orders a skill test's results (ST.7, Game/Runner.hs
// SkillTestResultOptions) says what it asks, from the question alone, the same after a reload:
// the test, its outcome and what it was made on above; "먼저 적용할 결과" and the results left;
// each result's source in the art slot, a committed card by its name with who committed it under.
//  - A failed investigation: Daisy and Wendy each commit "As you wish" (it may only go to another's
//    test) to Roland's, and the auto-fail comes → each copy's own draw, by who committed it.
//  - A won fight: Roland fights a Ghoul Minion (put in after, so the investigation draws no
//    attack) with Overpower → the fight's own result (the enemy's art: its Successful message
//    names it) and Overpower, Roland's commit.
// (card-commit covers a won investigation; a chaos token's own result is in the unit tests: no
// token of The Gathering asks one.)
import { id, surface, everyWindow, enemy, fight, investigate, answerCard, closeReveals } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'

const MINION = id(71)
const OVERPOWER = id(72)
const WISH = { daisy: { id: id(73), inv: 'c01002' }, wendy: { id: id(74), inv: 'c01005' } }

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(OVERPOWER, '01091'), debug.toHand(OVERPOWER, 'c01001'),
    ...Object.values(WISH).flatMap(({ id: cid, inv }) => [debug.createCard(cid, '09002'), debug.toHand(cid, inv)]),
    debug.forceTokens(['AutoFail', 'Zero']),
  ]) await engine.raw(m)
}

const commitTile = (code) => (p) => p.locator(`.skill-test-focus-wrapper .st-commit-hand-list .hybrid-card:has(img[src*="${code}"])`).first()

// The screen as Roland reads it: the line above the title, the title, and each row's two lines and art.
const screenOf = (c) => c.page('roland').evaluate(() => {
  const fs = document.querySelector('.gc-option-row')?.closest('.fs')
  if (!fs) return 'no result order screen'
  const rows = [...fs.querySelectorAll('.gc-option-row')].map((r) => [
    r.querySelector('.wide-tile__title')?.textContent.trim(),
    r.querySelector('.wide-tile__sub')?.textContent.trim() ?? '',
    r.querySelector('.wide-tile__art img')?.getAttribute('src')?.match(/(\d{5})/)?.[1] ?? 'no art',
  ].join(' / '))
  return [fs.querySelector('.fs-eyebrow')?.textContent, fs.querySelector('.fs-title')?.textContent, ...rows].join(' | ')
})
async function readsAsAndAfterReload(c, label, expected) {
  await c.until(label, async () => (await screenOf(c)) === expected || await screenOf(c))
  await c.sleep(1500) // the screen's entrance done, for the picture
  await c.shot(label.split(' ')[0], ['roland'])
  await c.reloadSame('roland')
  await c.until(`${label}, after a reload`, async () => (await screenOf(c)) === expected || await screenOf(c))
  return expected
}

export const steps = [
  {
    name: "Roland's turn",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Roland investigates; Daisy and Wendy each commit "As you wish"; the auto-fail → failure; the order screen names each copy by who committed it',
    run: async (c) => {
      await investigate(c, 'roland')
      await everyWindow(c, 'the intellect test', (s) => surface(s, 'skillTest'))
      await answerCard(c, 'daisy', commitTile('09002'))
      await answerCard(c, 'wendy', commitTile('09002'))
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await everyWindow(c, 'the failure stamp', (s) => s.testResult === 'failure')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      return readsAsAndAfterReload(c, 'failed order screen',
        '지식 테스트 실패 · 서재 조사 | 먼저 적용할 결과남은 결과 2개 | “분부대로 하겠소” / 데이지 워커 소모 / 09002 | “분부대로 하겠소” / 웬디 애덤스 소모 / 09002')
    },
  },
  {
    name: "Roland resolves Daisy's first, then Wendy's alone (no question) → the test ends",
    run: async (c) => {
      await c.answer('roland', (p) => p.locator('.gc-option-row', { hasText: '데이지' }))
      await c.until('the test to end', async () => (await c.engine.get()).skillTest == null || 'test still on', 30000)
    },
  },
  {
    name: 'A Ghoul Minion engages Roland; he fights it, commits Overpower, draws 0 → success; the order screen names the fight, the enemy and Overpower as his commit',
    run: async (c) => {
      await c.engine.raw(debug.createCard(MINION, '01160'))
      const stop = closeReveals(c) // the enemy's arrival is revealed to every seat
      await c.engine.raw(debug.placeCard('c01001', MINION))
      await c.decides('roland', 30000)
      await fight(c, 'roland', (await enemy(c, '01160')).id)
      await stop()
      await everyWindow(c, 'the combat test', (s) => surface(s, 'skillTest'))
      await answerCard(c, 'roland', commitTile('01091'))
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      return readsAsAndAfterReload(c, 'fight order screen',
        '힘 테스트 성공 · 구울 하수인 전투 | 먼저 적용할 결과남은 결과 2개 | 구울 하수인에게 피해 /  / 01160 | 제압 / 로랜드 뱅크스 소모 / 01091')
    },
  },
]
