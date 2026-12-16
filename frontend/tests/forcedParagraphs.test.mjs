import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { createServer } from 'vite'

// The forced-trigger modal shows only the forced paragraph of its card's text, after the keyword.
test('forcedParagraphsHtml keeps what follows the forced keyword', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  const { forcedParagraphsHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const words = ['강제', 'Forced']
  assert.equal(
    forcedParagraphsHtml("<b>출현</b> - 아무 텅 빈 장소. · <b>강제</b> - '사교도 시종'이 들어온 후: 파멸 1개.", words),
    "'사교도 시종'이 들어온 후: 파멸 1개.",
  )
  assert.equal(forcedParagraphsHtml('<b>Forced</b> – At the end of the round: discard.', words), 'At the end of the round: discard.')
  assert.equal(forcedParagraphsHtml('강제 - 하나 · 강제 - 둘', words), '하나<br>둘')
  // A day/night condition before the keyword stays.
  assert.equal(
    forcedParagraphsHtml('<b>(밤 <span class="night-icon"></span>) 강제</b> - 차례를 끝낸 후: 공포 1.', words),
    '(밤 <span class="night-icon"></span>) 차례를 끝낸 후: 공포 1.',
  )
  // A forced ability the card grants in quotes, up to the closing quote (an icon's class="" is no quote).
  assert.equal(
    forcedParagraphsHtml('공포를 놓습니다. · 각 장소는 다음 기능을 획득합니다: “<b>강제</b> - 들어온 후: <span class="agility-icon"></span> (3) 테스트.” 끝.', words),
    '들어온 후: <span class="agility-icon"></span> (3) 테스트.',
  )
  assert.equal(forcedParagraphsHtml('the agenda gains: "<b>Forced</b> - After doom: spawn it."', words), 'After doom: spawn it.')
  // Only a mention of forced abilities: the whole text, unchanged.
  assert.equal(forcedParagraphsHtml("'원혼의 미련'의 강제 기능을 격발합니다.", words), "'원혼의 미련'의 강제 기능을 격발합니다.")
  assert.equal(forcedParagraphsHtml('<b>출현</b> - 서재.', words), '<b>출현</b> - 서재.')
})

// A ForcedAbility names no face: its text is read from the face that prints it.
test('forcedFaceHtml reads the face that prints the forced ability', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  const { forcedFaceHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const words = ['강제', 'Forced']
  const cards = {
    '03047b': { text: '<b>목표</b> - 버려지려 할 때 진행합니다.', back_text: '공포를 놓습니다.\n다음 기능을 획득합니다: “<b>강제</b> - 나간 후: 테스트.”' },
    '90001': { text: '<b>강제</b> - 들어온 후: 앞면.', back_text: '<b>강제</b> - 들어온 후: 뒷면.' },
    '90002': { text: '<b>출현</b> - 서재.' },
  }
  const db = { dbCardsIndex: new Map(Object.entries(cards)) }
  const ref = (kind, id, extra = {}) => ({ kind, id, cardCode: `c${id}`, isGhost: false, ...extra })
  const game = { locations: { L: { revealed: false } , R: { revealed: true } } }
  // Only the back prints it (an act in play or out).
  assert.equal(forcedFaceHtml(game, db, ref('act', '03047b', { isGhost: true }), words), '나간 후: 테스트.')
  assert.equal(forcedFaceHtml(game, db, ref('act', '03047b'), words), '나간 후: 테스트.')
  // Both faces print one: the face the state shows.
  assert.equal(forcedFaceHtml(game, db, { ...ref('location', '90001'), id: 'L' }, words), '들어온 후: 뒷면.')
  assert.equal(forcedFaceHtml(game, db, { ...ref('location', '90001'), id: 'R' }, words), '들어온 후: 앞면.')
  // Neither: null, and the caller keeps the whole text.
  assert.equal(forcedFaceHtml(game, db, ref('location', '90002'), words), null)
})
