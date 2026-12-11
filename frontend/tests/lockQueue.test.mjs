import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))

/* One seat's screen, driven the way Game.vue (results, the lock, the drain) and
 * ActionAnnouncer (rows) use the lock queue. `seen` is what the seat showed, in order.
 * A row names a card as `[id]`; a reveal carries the id of its card. */
async function seat(t, { announcer = true } = {}) {
  const server = await createServer({ root, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { createLockQueue } = await server.ssrLoadModule('/src/arkham/lockQueue.ts')
  const lock = { value: false, by: null }
  const q = createLockQueue((r) => handle(r), () => lock.value)
  const seen = []
  let board = 0
  let arrived = 0

  const take = (by) => Object.assign(lock, { value: true, by })
  // Game.vue's watcher on uiLock.
  const free = () => {
    Object.assign(lock, { value: false, by: null })
    q.drain()
  }
  // ActionAnnouncer: rows play now, or wait their turn.
  const play = (rows) => {
    if (lock.by !== 'playback') take('playback')
    seen.push(...rows.map((r) => `row ${r.text}`))
  }
  function handle(r) {
    if (r.tag === 'GameCard') {
      if (!r.placed && q.hold({ ...r, placed: true }, [r.card], arrived)) return
      if (lock.value) return q.push(r)
      take('reveal')
      seen.push(`reveal ${r.card}`)
      return
    }
    // GameUpdate: the board moves at once; the question waits while the lock is held.
    const queued = lock.value
    if (queued) q.push({ ...r, replay: true })
    if (r.seq < board) return // a replay overtaken by a newer update
    board = r.seq
    if (!r.replay)
      q.applying(r.seq, () => {
        if (!announcer) return
        const rows = r.rows.map((text, i) => ({ text, seq: r.seq * 100 + i, cards: [...text.matchAll(/\[(\w+)\]/g)].map((m) => m[1]) }))
        q.turn(lock.by === 'playback', rows, rows, play)
      })
    if (lock.value && !queued) q.push({ ...r, replay: true })
    if (!lock.value) seen.push(`question ${r.seq}`)
  }
  return {
    seen,
    lock,
    reveal: (card) => handle({ tag: 'GameCard', card }),
    update: (...rows) => handle({ tag: 'GameUpdate', seq: ++arrived, rows }),
    undo: () => q.dropResults(),
    // The playback ran out of rows, or the reveal was dismissed.
    done: free,
  }
}

test('a reveal plays right after the row that drew its card, even one that came in during the playback', async (t) => {
  const s = await seat(t)
  s.update('roland draws [ghoul]', 'ghoul spawns')
  // Daisy's draw comes in while Roland's rows still play, then the update that drew it.
  s.reveal('rats')
  s.update('daisy draws [rats]', 'rats attack')
  s.done() // the rows that were playing
  s.done() // the reveal closes
  s.done() // the rest of Daisy's rows
  assert.deepEqual(s.seen, [
    'row roland draws [ghoul]',
    'row ghoul spawns',
    'row daisy draws [rats]',
    'reveal rats',
    'row rats attack',
    'question 2',
  ])
})

test('an upkeep draw plays in log order: after the rows logged before it, before those after it', async (t) => {
  const s = await seat(t)
  s.reveal('flashlight')
  s.update('enemy phase', 'upkeep phase', 'roland draws [flashlight]', 'roland gains resources')
  assert.deepEqual(s.seen, ['row enemy phase', 'row upkeep phase', 'row roland draws [flashlight]'])
  s.done()
  s.done()
  s.done()
  assert.deepEqual(s.seen, [
    'row enemy phase',
    'row upkeep phase',
    'row roland draws [flashlight]',
    'reveal flashlight',
    'row roland gains resources',
    'question 1',
  ])
})

test('a reveal no row names plays after all of its update\'s rows', async (t) => {
  const s = await seat(t)
  s.reveal('rats')
  s.update('a', 'b')
  s.done()
  s.done()
  assert.deepEqual(s.seen, ['row a', 'row b', 'reveal rats', 'question 1'])
})

test('with no rows played the held reveal still comes before the update\'s question', async (t) => {
  const s = await seat(t, { announcer: false })
  s.reveal('rats')
  assert.deepEqual(s.seen, [])
  s.update()
  assert.deepEqual(s.seen, ['reveal rats'])
  s.done()
  assert.deepEqual(s.seen, ['reveal rats', 'question 1'])
})

test('an undo drops a reveal held for its rows', async (t) => {
  const s = await seat(t)
  s.reveal('rats')
  s.undo()
  s.update('a')
  s.done()
  assert.deepEqual(s.seen, ['row a', 'question 1'])
})

test('a reveal whose row came in the last update plays as it arrives, and hands the lock to the rows queued behind it', async (t) => {
  const s = await seat(t)
  // The draw is logged first when a question comes in between (a weakness with Foresight).
  s.update('daisy draws [weakness]')
  s.done()
  s.reveal('weakness')
  assert.deepEqual(s.seen, ['row daisy draws [weakness]', 'question 1', 'reveal weakness'])
  s.update('weakness attacks')
  s.done() // the reveal closes
  // The drain gave the lock straight to the playback: the question is still held back.
  assert.equal(s.lock.by, 'playback')
  s.done()
  assert.deepEqual(s.seen, ['row daisy draws [weakness]', 'question 1', 'reveal weakness', 'row weakness attacks', 'question 2'])
})
