import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

test('log news: rows past the last unchanged row, renumbered after an undo', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { logNews } = await server.ssrLoadModule('/src/arkham/logNews.ts')
  const row = (seq, text, step = seq) => ({ seq, step, body: [{ tag: 'LogText', contents: text }] })
  const seqs = (r) => r.fresh.map((e) => e.seq)

  const base = [row(1, 'a'), row(2, 'b'), row(3, 'c')]
  const { sigs } = logNews(new Map(), base)
  // New rows appended.
  assert.deepEqual(seqs(logNews(sigs, [...base, row(4, 'd')])), [4])
  // Scrollback paged in front: history.
  assert.deepEqual(seqs(logNews(sigs, [row(0, 'z'), ...base])), [])
  // Undo back to 2, then a new action numbered 3 again.
  const undone = logNews(sigs, [row(1, 'a'), row(2, 'b')])
  assert.deepEqual(seqs(undone), [])
  assert.equal(undone.kept, 2)
  assert.deepEqual(seqs(logNews(undone.sigs, [row(1, 'a'), row(2, 'b'), row(3, 'new')])), [3])
  // Undo and a new action in one update: the rewritten row is news.
  assert.deepEqual(seqs(logNews(sigs, [row(1, 'a'), row(2, 'b'), row(3, 'new', 9)])), [3])
  // An undo past the whole tail: nothing can be told apart.
  assert.equal(logNews(sigs, [row(10, 'x'), row(11, 'y')]).rewound, true)
  assert.deepEqual(seqs(logNews(sigs, [row(10, 'x'), row(11, 'y')])), [])
})

test('log news: the place a row is about, for the 재생 모달 to sit beside', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { logPrimaryId } = await server.ssrLoadModule('/src/arkham/logNews.ts')
  const ref = (entityId, cardId = null) => ({ tag: 'LogRefPart', contents: { kind: 'RefInvestigator', entityId, cardId } })
  const count = { tag: 'LogText', contents: '1' }
  // A move: its destination, not who moved.
  assert.equal(logPrimaryId({ investigator: ref('roland'), location: ref('hallway') }), 'hallway')
  // Damage: who took it, not its source.
  assert.equal(logPrimaryId({ count, source: ref('rats'), target: ref('roland') }), 'roland')
  // A drawn card: who drew it.
  assert.equal(logPrimaryId({ card: ref(null, 'card1'), investigator: ref('roland') }), 'roland')
  // No named role: the first place named; none at all: nothing.
  assert.equal(logPrimaryId({ count, card: ref(null, 'card1') }), 'card1')
  assert.equal(logPrimaryId({ count }), null)
})

test('another seat reads a draw with no card, and no other row addressed to the drawer', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { forSeat } = await server.ssrLoadModule('/src/arkham/logNews.ts')
  const ref = (contents) => ({ tag: 'LogRefPart', contents })
  const who = ref({ kind: 'RefInvestigator', entityId: 'i1' })
  const row = (seq, key, vars, audience) => ({ seq, body: [{ tag: 'LogI18n', contents: [key, vars] }], audience, children: [] })
  const only = { tag: 'OnlyPlayer', contents: 'p1' }
  const log = [
    row(1, 'log.drawsCardFrom', { investigator: who, card: ref({ kind: 'RefCard', cardCode: '01087' }), source: ref({ kind: 'RefAsset' }) }, only),
    row(2, 'log.returnsCardsFromDiscardToHand', { investigator: who }, only),
    row(3, 'log.movesTo', { investigator: who }, { tag: 'Everyone' }),
  ]
  // The drawer reads every row as it is.
  assert.deepEqual(forSeat(log, 'p1'), log)
  // Another seat, or a spectator: the draw with the investigator alone, the other private row gone.
  for (const seat of ['p2', null]) {
    const seen = forSeat(log, seat)
    assert.deepEqual(seen.map((e) => e.seq), [1, 3])
    assert.deepEqual(seen[0].body, [{ tag: 'LogI18n', contents: ['log.drawsHiddenCard', { investigator: who }] }])
    assert.equal(seen[0].audience.tag, 'Everyone')
  }
})
