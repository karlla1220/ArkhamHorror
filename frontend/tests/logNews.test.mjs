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
