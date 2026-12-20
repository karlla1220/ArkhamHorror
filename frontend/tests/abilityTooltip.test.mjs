import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('an ability tooltip whose key has no message is not printed as the key', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { formatAbilityTooltipHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const messages = { 'scenario.tooltip.known': 'Resign.' }
  const tr = (key) => messages[key] ?? key

  assert.equal(formatAbilityTooltipHtml('$scenario.tooltip.parlor.resign', tr), null)
  assert.equal(formatAbilityTooltipHtml('$scenario.tooltip.known', tr), 'Resign.')
  assert.equal(formatAbilityTooltipHtml(null, tr), null)
})

test("an investigator's end turn button is not described by their card text", async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { formatChoiceDescriptionHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const dbCards = { getDbCard: (code) => (code === '01001' ? { text: '[reaction] 당신이 적을 하나 쓰러뜨린 후…' } : null) }
  const roland = { kind: 'investigator', id: 'c01001', cardCode: 'c01001' }
  const tr = (key) => key

  // Round 41: Roland's portrait picker described "차례 마치기" with Roland's reaction.
  const endTurn = { message: { tag: 'EndTurnButton', investigatorId: 'c01001' }, ability: null, sourceRef: roland, isFallback: false }
  assert.equal(formatChoiceDescriptionHtml(endTurn, tr, dbCards), null)

  // His own ability without an engine tooltip still reads his card.
  const ability = { message: { tag: 'AbilityLabel' }, ability: { tooltip: null }, sourceRef: roland, isFallback: false }
  assert.match(formatChoiceDescriptionHtml(ability, tr, dbCards), /쓰러뜨린 후/)
})

test("an ability without a tooltip reads its own paragraph; a basic action reads none", async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { formatChoiceDescriptionHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const text = '<b>폭로</b> - 당신이 위치한 장소에 부착합니다.\n<b>강제</b> - 나간 후: 공포를 1 받습니다.\n[action] 단서 1개를 부착된 장소에 놓습니다.'
  const dbCards = { getDbCard: (code) => (code === '03094' ? { text } : null) }
  const src = { kind: 'treachery', id: 't1', cardCode: 'c03094' }
  const tr = (key) => key
  const base = { message: { tag: 'AbilityLabel' }, ability: { tooltip: null }, sourceRef: src, isFallback: false, isBasic: false }

  // 영혼의 고문 attached to 배우 휴게실: its ➤ row described itself with 폭로.
  const action = formatChoiceDescriptionHtml({ ...base, kind: 'action', triggerKind: null }, tr, dbCards)
  assert.match(action, /단서 1개/)
  assert.doesNotMatch(action, /폭로|강제/)
  const forced = formatChoiceDescriptionHtml({ ...base, kind: 'trigger', triggerKind: 'forced' }, tr, dbCards)
  assert.match(forced, /공포를 1/)
  assert.doesNotMatch(forced, /폭로|단서/)

  // 매표소's forced ability granted by act 2b read 매표소's own ➤ (자원 5개): it reads the act's back.
  const act = { text: '<b>목표</b> - 진행합니다.', back_text: '공포를 놓습니다. 다음 기능을 획득합니다: “<b>강제</b> - 이 장소에서 나간 후: 테스트.”' }
  const lookup = { getDbCard: (code) => (code === '03047b' ? act : code === '03054' ? { text: '[action]: 자원을 5개 획득합니다.' } : null) }
  const grantedForced = formatChoiceDescriptionHtml(
    { ...base, kind: 'trigger', triggerKind: 'forced', ability: { tooltip: null, cardCode: 'c03047b' }, sourceRef: { kind: 'location', id: 'l1', cardCode: 'c03054' } },
    tr, lookup,
  )
  assert.match(grantedForced, /나간 후/)
  assert.doesNotMatch(grantedForced, /자원/)

  // A constant ability (no icon) beside a reaction on one card: each reads its own (방벽 (2), 어스름 은신 (2)).
  const both = { getDbCard: () => ({ text: '봉인(0). 토큰을 봉인해도 됩니다.\n[reaction] 교전할 때: 소진합니다.' }) }
  const constant = formatChoiceDescriptionHtml({ ...base, kind: 'trigger', triggerKind: 'constant' }, tr, both)
  assert.match(constant, /봉인해도/)
  assert.doesNotMatch(constant, /소진합니다/)
  assert.doesNotMatch(formatChoiceDescriptionHtml({ ...base, kind: 'trigger', triggerKind: 'reaction' }, tr, both), /봉인/)

  // A basic investigate is the location's, not its card's ability.
  assert.equal(formatChoiceDescriptionHtml({ ...base, kind: 'action', isBasic: true }, tr, dbCards), null)
})

test('two abilities of one kind on a card each read their own paragraph', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { formatChoiceDescriptionHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const tr = (key) => (key === 'Resign' ? '후퇴' : key)
  const read = (text, index, { kind = 'action', triggerKind = null, actions = [] } = {}) => formatChoiceDescriptionHtml(
    { message: { tag: 'AbilityLabel' }, ability: { tooltip: null, index }, actions, kind, triggerKind, sourceRef: { kind: 'location', id: 'l1', cardCode: 'c1' }, isFallback: false, isBasic: false },
    tr, { getDbCard: () => ({ text }) },
  )
  // 탐사대 야영지 (04050) numbers its second ability 2, 입구 (04060) 1; resign is 99 on both.
  const camp = '[action]: <b>후퇴.</b> 위험합니다!\n[action]: 탐험 물자를 확인합니다.'
  for (const index of [1, 2]) {
    assert.match(read(camp, index), /물자/)
    assert.doesNotMatch(read(camp, index), /위험/)
  }
  assert.match(read(camp, 99, { actions: ['Resign'] }), /위험/)
  assert.doesNotMatch(read(camp, 99, { actions: ['Resign'] }), /물자/)

  // Neither is a resign: the number, counted over every marked paragraph, tells them apart.
  const maze = '지속.\n[free] 하나.\n[action] 둘.\n[action] 셋.'
  assert.doesNotMatch(read(maze, 2), /셋|하나/)
  assert.doesNotMatch(read(maze, 3), /둘|하나/)
  // A number that names no paragraph of its kind guesses nothing: both are shown.
  assert.match(read(maze, 1), /둘.*셋/)
  // Forced abilities are not always numbered as printed: both are shown.
  assert.match(read('<b>강제</b> - 하나.\n<b>강제</b> - 둘.', 1, { kind: 'trigger', triggerKind: 'forced' }), /하나.*둘/)
})
