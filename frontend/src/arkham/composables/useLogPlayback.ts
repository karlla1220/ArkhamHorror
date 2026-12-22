import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

/* The playback of new log rows (ActionAnnouncer), shared with what shows the same rows:
 * - holding: uiLock is held by the playback rather than by a reveal. A skill test's
 *   intro waits for either, but only a reveal means the cause card was already shown.
 * - playing: the seq of the row being played now, which the log panel lights up.
 * - fresh: the rows of the latest playback, which the log panel marks as just arrived.
 * - unrevealed: rows whose chaos tokens a reel has still to land; the log panel keeps their
 *   faces covered until it does.
 * - handledSeqs: log row seqs another surface already played as its own resolution beat
 *   (DamageSoakModal's recipient hits), so ActionAnnouncer skips replaying the same row.
 * Provided by Game.vue, so the log panel beside the board sees it too. */
export interface LogPlaybackState {
  holding: Ref<boolean>
  playing: Ref<number | null>
  fresh: Ref<ReadonlySet<number>>
  unrevealed: Ref<ReadonlySet<number>>
  handledSeqs: Set<number>
}

const key: InjectionKey<LogPlaybackState> = Symbol('logPlayback')
const make = (): LogPlaybackState => ({
  holding: ref(false),
  playing: ref(null),
  fresh: ref(new Set()),
  unrevealed: ref(new Set()),
  handledSeqs: new Set<number>(),
})
const fallback = make()

export function provideLogPlayback(): LogPlaybackState {
  const state = make()
  provide(key, state)
  return state
}

export function useLogPlayback(): LogPlaybackState {
  return inject(key, fallback)
}
