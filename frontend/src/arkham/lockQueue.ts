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
 * hands the lock from one to the next directly: no question shows in between. */

type Item = { tag: string; seq?: number }
type Turn = { tag: 'LockTurn'; start: () => void }

export function createLockQueue<T extends Item>() {
  let items: (T | Turn)[] = []
  // The GameUpdate whose log is being applied: the rows it brings belong in front of it.
  let applying: number | null = null
  const updateAt = () =>
    applying === null ? -1 : items.findIndex((r) => r.tag === 'GameUpdate' && r.seq === applying)
  /* Whether anything that arrived before the update being applied still waits. Older
   * updates do not count: the one being applied supersedes the questions they hold. */
  const ahead = () => {
    const at = updateAt()
    return items.slice(0, at < 0 ? items.length : at).some((r) => r.tag !== 'GameUpdate')
  }

  return {
    push(item: T) {
      items.push(item)
    },
    /* Apply the log of the update numbered `seq`; rows it brings wait in front of it. */
    applying<R>(seq: number, apply: () => R): R {
      applying = seq
      try {
        return apply()
      } finally {
        applying = null
      }
    },
    /* The playback has new rows. They play now when the lock is free or already the
     * playback's (`own`) and nothing queued arrived before them; otherwise `start` is
     * queued and called when their turn comes, with the lock free. */
    turn(free: boolean, own: boolean, start: () => void): boolean {
      if ((free || own) && !ahead()) return true
      const at = updateAt()
      const turn: Turn = { tag: 'LockTurn', start }
      if (at < 0) items.push(turn)
      else items.splice(at, 0, turn)
      return false
    },
    /* The lock is free: hand it on, in arrival order, until something takes it. */
    drain(locked: () => boolean, handle: (item: T) => void) {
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
