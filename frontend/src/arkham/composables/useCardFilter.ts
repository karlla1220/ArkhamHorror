import { computed, reactive, ref } from 'vue'
import { useDbCardStore } from '@/stores/dbCards'

/** A phone's screen of card faces, three a row: more cards to choose than this get the filter
 *  line, and more cards shown than this fold the ones that cannot be chosen (CardGroups). */
export const ONE_SCREEN = 12

const PLAYER_TYPES = ['asset', 'event', 'skill']

/* One line of filter over the cards to choose (CardFilterBar): their type and their name. Screen
 * state only; with one screen of cards or fewer it is off and every card matches. */
export function useCardFilter(codes: () => readonly string[]) {
  const db = useDbCardStore()
  const type = ref('')
  const query = ref('')
  const cardOf = (code: string) => db.getDbCard(code.replace(/^c/, ''))
  const active = computed(() => codes().length > ONE_SCREEN)
  // The types the cards have, in one order. Among a player's cards a weakness's type gets no button.
  const types = computed(() => {
    const names = new Map(codes().flatMap((code) => {
      const card = cardOf(code)
      return card ? [[card.type_code, card.type_name] as const] : []
    }))
    const player = PLAYER_TYPES.filter((k) => names.has(k))
    const keys = player.length ? player : [...names.keys()].sort()
    return keys.length > 1 ? keys.map((key) => ({ key, name: names.get(key) ?? key })) : []
  })
  const chosen = computed(() => (types.value.some((k) => k.key === type.value) ? type.value : ''))
  function matches(code: string): boolean {
    if (!active.value) return true
    const card = cardOf(code)
    const q = query.value.trim().toLowerCase()
    return (!chosen.value || card?.type_code === chosen.value) && (!q || (card?.name ?? code).toLowerCase().includes(q))
  }
  return reactive({ type: chosen, setType: (key: string) => { type.value = key }, query, active, types, matches })
}
export type CardFilter = ReturnType<typeof useCardFilter>
