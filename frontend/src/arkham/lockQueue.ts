import { inject, provide, type InjectionKey } from 'vue'

/* What waits for uiLock, in the order it arrived (AGENTS.md: playback may delay a
 * question; it never loses or reorders what arrived meanwhile).
 *
 * Two kinds of thing wait here. Server results that arrived while the lock was held
 * (a reveal, a GameUpdate whose question is held back), and turns of the log's
 * playback (ActionAnnouncer): the rows a GameUpdate brought when they could not play
 * at once. A turn goes in front of the update that brought it, so that update's
 * question comes after its rows, and behind everything that arrived before it, so a
 * reveal that came in during the playback is not overtaken by later rows. The drain
 * hands the lock from one to the next directly: no question shows in between.
 *
 * One exception to arrival order. The backend sends a reveal or a draw (GameCard,
 * GameCardOnly, GameDrewCards) the moment it happens, but the rows that led to it only
 * in the GameUpdate sent when the engine stops at its next question. So such a result
 * is held (`hold`) until the next update brings rows, and plays right after the row
 * that names its card (by card id), or after all that update's rows if none does. One
 * whose row already came in the last rows (a question came in between) plays as it
 * arrives. The match only places it; every row and every result still shows. */

type Item = { tag: string; seq?: number }
type Turn = { tag: 'LockTurn'; start: () => void }
// A new log row: its seq and the card ids it names.
export type RowCards = { seq: number; cards: readonly string[] }
type Held<T> = { item: T; cards: readonly string[]; after: number }

/* `handle` and `locked` are Game.vue's: what plays a result, and whether uiLock is held. */
export function createLockQueue<T extends Item>(handle: (item: T) => void = () => {}, locked: () => boolean = () => false) {
  let items: (T | Turn)[] = []
  // The GameUpdate whose log is being applied: the rows it brings belong in front of it.
  let applying: number | null = null
  // Reveals and draws waiting for their rows; `after`: the last update that had arrived with them.
  let held: Held<T>[] = []
  // The rows the playback last brought: a card one of them names is not waited for.
  let lastRows: readonly RowCards[] = []
  const updateAt = () =>
    applying === null ? -1 : items.findIndex((r) => r.tag === 'GameUpdate' && r.seq === applying)
  /* Whether anything that arrived before the update being applied still waits. Older
   * updates do not count: the one being applied supersedes the questions they hold. */
  const ahead = () => {
    const at = updateAt()
    return items.slice(0, at < 0 ? items.length : at).some((r) => r.tag !== 'GameUpdate')
  }
  /* In front of the update being applied, in order. With nothing ahead, the first take
   * the lock now if they can: a result when it is free, a turn also when it is already
   * the playback's (`own`). Returns how many started now. */
  function place(parts: (T | Turn)[], own: boolean): number {
    let now = 0
    if (!ahead())
      for (const part of parts) {
        if (part.tag === 'LockTurn' ? locked() && !own : locked()) break
        if (part.tag === 'LockTurn') (part as Turn).start()
        else handle(part as T)
        now++
      }
    const rest = parts.slice(now)
    const at = updateAt()
    if (at < 0) items.push(...rest)
    else items.splice(at, 0, ...rest)
    return now
  }
  // The held results the update being applied brings the rows of, in arrival order.
  function claim(): Held<T>[] {
    if (applying === null) return []
    const seq = applying
    const mine = held.filter((h) => h.after < seq)
    held = held.filter((h) => h.after >= seq)
    return mine
  }

  return {
    push(item: T) {
      items.push(item)
    },
    /* A reveal or draw arrived, after update number `after`. Held for the rows that drew
     * its cards, unless the last rows already named one; false: it plays as it arrives. */
    hold(item: T, cards: readonly string[], after: number): boolean {
      if (lastRows.some((r) => r.cards.some((c) => cards.includes(c)))) return false
      held.push({ item, cards, after })
      return true
    },
    /* Apply the log of the update numbered `seq`; rows it brings wait in front of it, and
     * so does anything held for it that its rows did not place. */
    applying<R>(seq: number, apply: () => R): R {
      applying = seq
      try {
        return apply()
      } finally {
        place(claim().map((h) => h.item), false)
        applying = null
      }
    },
    /* The playback has new rows (`fresh`: every new row, `rows`: those it plays, in play
     * order). They play now when the lock is free or already the playback's (`own`) and
     * nothing queued arrived before them; otherwise `start` is called when their turn
     * comes, with the lock free. A held reveal or draw goes right after the last row up
     * to the first one naming its card, splitting the rows into turns around it.
     * Returns the parts of `rows` that wait. */
    turn<R extends { seq: number }>(own: boolean, fresh: readonly RowCards[], rows: R[], start: (rows: R[]) => void): R[][] {
      if (fresh.length > 0) lastRows = fresh
      const firstNaming = (card: string) => fresh.find((r) => r.cards.includes(card))?.seq ?? -Infinity
      const placed = claim()
        .map((h) => ({ item: h.item, at: Math.max(...h.cards.map(firstNaming)) }))
        .map((p) => ({ ...p, at: p.at === -Infinity ? Infinity : p.at }))
        .sort((a, b) => a.at - b.at)
      const parts: (T | Turn)[] = []
      // Each turn's rows, by its index in `parts`.
      const segments: [number, R[]][] = []
      let from = 0
      const cut = (to: number) => {
        if (to <= from) return
        const segment = rows.slice(from, to)
        segments.push([parts.length, segment])
        parts.push({ tag: 'LockTurn', start: () => start(segment) })
        from = to
      }
      for (const p of placed) {
        cut(rows.reduce((end, r, i) => (r.seq <= p.at ? i + 1 : end), from))
        parts.push(p.item)
      }
      cut(rows.length)
      const now = place(parts, own)
      return segments.filter(([at]) => at >= now).map(([, segment]) => segment)
    },
    /* The lock is free: hand it on, in arrival order, until something takes it. */
    drain() {
      while (!locked() && items.length > 0) {
        const next = items.shift()!
        if (next.tag === 'LockTurn') (next as Turn).start()
        else handle(next as T)
      }
    },
    /* An undo: the results held from the steps it undid are gone. The playback's turns
     * stay; it drops the undone rows itself, and the rest are still news. */
    dropResults() {
      items = items.filter((r) => r.tag === 'LockTurn')
      held = []
      lastRows = []
    },
  }
}

export type LockQueue = ReturnType<typeof createLockQueue>

const key: InjectionKey<LockQueue> = Symbol('lockQueue')

export function provideLockQueue(queue: LockQueue) {
  provide(key, queue)
}

// Outside a game page (a replay) nothing else takes the lock: a queue of its own will do.
export function useLockQueue(): LockQueue {
  return inject(key, () => createLockQueue(), true)
}
