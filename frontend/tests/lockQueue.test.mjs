import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))

/* One seat's screen, driven the way Game.vue (results, the lock, the drain) and
 * ActionAnnouncer (rows) use the lock queue. `seen` is what the seat showed, in order. */
async function seat(t) {
  const server = await createServer({ root, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { createLockQueue } = await server.ssrLoadModule('/src/arkham/lockQueue.ts')
  const q = createLockQueue()
  const lock = { value: false, by: null }
  const seen = []
  let board = 0

  const take = (by) => Object.assign(lock, { value: true, by })
  // Game.vue's watcher on uiLock.
  const free = () => {
    Object.assign(lock, { value: false, by: null })
    q.drain(() => lock.value, handle)
  }
  // ActionAnnouncer: rows play now, or wait their turn.
  const play = (rows) => {
    if (lock.by !== 'playback') take('playback')
    seen.push(...rows.map((r) => `row ${r}`))
  }
  function handle(r) {
    if (r.tag === 'GameCard') {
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
    if (!r.replay && r.rows.length > 0)
      q.applying(r.seq, () => {
        if (q.turn(!lock.value, lock.by === 'playback', () => play(r.rows))) play(r.rows)
      })
    if (lock.value && !queued) q.push({ ...r, replay: true })
    if (!lock.value) seen.push(`question ${r.seq}`)
  }
  let seq = 0
  return {
    seen,
    lock,
    reveal: (card) => handle({ tag: 'GameCard', card }),
    update: (...rows) => handle({ tag: 'GameUpdate', seq: ++seq, rows }),
    // The playback ran out of rows, or the reveal was dismissed.
    done: free,
  }
}

test('a reveal that arrives during the playback shows before the rows of a later update', async (t) => {
  const s = await seat(t)
  s.update('roland draws ghoul minion', 'ghoul minion spawns')
  // Daisy's draw comes in while Roland's rows still play, then the update that drew it.
  s.reveal('swarm of rats')
  s.update('daisy draws swarm of rats', 'swarm of rats spawns')
  s.done() // the rows that were playing
  s.done() // the reveal closes
  s.done() // Daisy's rows
  assert.deepEqual(s.seen, [
    'row roland draws ghoul minion',
    'row ghoul minion spawns',
    'reveal swarm of rats',
    'row daisy draws swarm of rats',
    'row swarm of rats spawns',
    'question 2',
  ])
})

test('a closing reveal hands the lock to the rows queued behind it, with no question in between', async (t) => {
  const s = await seat(t)
  s.reveal('swarm of rats')
  s.update('swarm of rats spawns')
  s.done() // the reveal closes
  // The drain gave the lock straight to the playback: the question is still held back.
  assert.equal(s.lock.by, 'playback')
  assert.deepEqual(s.seen, ['reveal swarm of rats', 'row swarm of rats spawns'])
  s.done()
  assert.deepEqual(s.seen, ['reveal swarm of rats', 'row swarm of rats spawns', 'question 1'])
})
