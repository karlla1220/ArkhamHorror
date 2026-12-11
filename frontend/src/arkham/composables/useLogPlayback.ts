import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

/* The playback of new log rows (ActionAnnouncer), shared with what shows the same rows:
 * - holding: uiLock is held by the playback rather than by a reveal. A skill test's
 *   intro waits for either, but only a reveal means the cause card was already shown.
 * - playing: the seq of the row being played now, which the log panel lights up.
 * - fresh: the rows of the latest playback, which the log panel marks as just arrived.
 * - snapshot: set while a whole state fetched over REST (the first load, a reconnect, a
 *   refetch after an update failed to decode) replaces the log. Only updates pushed over
 *   the socket play back; a snapshot is history, the same as after a reload.
 * Provided by Game.vue, so the log panel beside the board sees it too. */
export interface LogPlaybackState {
  holding: Ref<boolean>
  playing: Ref<number | null>
  fresh: Ref<ReadonlySet<number>>
  snapshot: Ref<boolean>
}

const key: InjectionKey<LogPlaybackState> = Symbol('logPlayback')
const make = (): LogPlaybackState => ({ holding: ref(false), playing: ref(null), fresh: ref(new Set()), snapshot: ref(false) })
const fallback = make()

export function provideLogPlayback(): LogPlaybackState {
  const state = make()
  provide(key, state)
  return state
}

export function useLogPlayback(): LogPlaybackState {
  return inject(key, fallback)
}
