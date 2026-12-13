/* Finished answers by request (app.ts requestKey), in SQLite so they survive a
 * restart: asking the same thing again replays the stored events instead of
 * paying for the model. node:sqlite is built into Node 24 (no dependency); it
 * prints one ExperimentalWarning on first use. */

import { DatabaseSync } from 'node:sqlite'
import type { AdviseEvent } from './advise'

export type AnswerCache = {
  get(key: string): AdviseEvent[] | undefined
  /** Only for a complete answer: a stream that ended in an error is never stored. */
  set(key: string, events: AdviseEvent[]): void
  close(): void
}

const DAY = 24 * 60 * 60 * 1000

export function openAnswerCache(path: string, opts: { maxRows?: number; maxAgeDays?: number; now?: () => number } = {}): AnswerCache {
  const maxRows = opts.maxRows ?? 2000
  const maxAge = (opts.maxAgeDays ?? 30) * DAY
  const now = opts.now ?? Date.now
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE IF NOT EXISTS answers (key TEXT PRIMARY KEY, events TEXT NOT NULL, created_at INTEGER NOT NULL)')
  const read = db.prepare('SELECT events FROM answers WHERE key = ? AND created_at >= ?')
  const write = db.prepare('INSERT OR REPLACE INTO answers (key, events, created_at) VALUES (?, ?, ?)')
  const expire = db.prepare('DELETE FROM answers WHERE created_at < ?')
  // Newest first by time, then by insertion for rows written in the same millisecond.
  const trim = db.prepare('DELETE FROM answers WHERE rowid IN (SELECT rowid FROM answers ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)')

  return {
    get(key) {
      const row = read.get(key, now() - maxAge) as { events: string } | undefined
      return row ? (JSON.parse(row.events) as AdviseEvent[]) : undefined
    },
    set(key, events) {
      write.run(key, JSON.stringify(events), now())
      expire.run(now() - maxAge)
      trim.run(maxRows)
    },
    close() {
      db.close()
    },
  }
}
