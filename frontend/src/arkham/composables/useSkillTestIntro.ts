import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

/* While a new skill test is being introduced (its cause shown, then flown into the
 * test screen's header), the test screen is laid out but kept invisible, so the
 * flight has a real header slot to land on. Provided by Scenario, set by
 * SkillTestIntro, read by SkillTestFocusModal. */
export interface SkillTestIntroState {
  pending: Ref<boolean>
}

const key: InjectionKey<SkillTestIntroState> = Symbol('skillTestIntro')
const fallback: SkillTestIntroState = { pending: ref(false) }

export function provideSkillTestIntro(): SkillTestIntroState {
  const state = { pending: ref(false) }
  provide(key, state)
  return state
}

export function useSkillTestIntro(): SkillTestIntroState {
  return inject(key, fallback)
}
