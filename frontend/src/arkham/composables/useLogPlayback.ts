import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

/* Whether uiLock is held by the playback of new log rows (ActionAnnouncer) rather than
 * by a reveal. A skill test's intro waits for either, but only a reveal means the
 * cause card was already shown. Provided by Scenario. */
export interface LogPlaybackState {
  holding: Ref<boolean>
}

const key: InjectionKey<LogPlaybackState> = Symbol('logPlayback')
const fallback: LogPlaybackState = { holding: ref(false) }

export function provideLogPlayback(): LogPlaybackState {
  const state = { holding: ref(false) }
  provide(key, state)
  return state
}

export function useLogPlayback(): LogPlaybackState {
  return inject(key, fallback)
}
