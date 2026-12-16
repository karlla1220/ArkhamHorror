import { computed, ref, watch } from 'vue'

/* The card view's paging (AGENTS.md, Screen rules: one press): a card view opened from a
 * choice pages left and right through the other cards the same question lets be chosen,
 * and no others; one opened only to read a card pages through the group it was read in.
 * Round, as a hand is. `pages` is the list to page through, read when it changes: a card
 * chosen (and gone) moves the view to the card that took its place, the last one shuts it. */
export function useCardPages<T>(pages: () => readonly T[], codeOf: (page: T) => string | null) {
  const index = ref<number | null>(null)
  const count = computed(() => pages().length)
  const current = computed(() => (index.value === null ? null : pages()[index.value] ?? null))
  const at = (i: number) => {
    const list = pages()
    return list.length ? list[((i % list.length) + list.length) % list.length] : undefined
  }
  const sheet = computed(() => {
    if (index.value === null || !current.value) return null
    const code = codeOf(current.value)
    if (!code) return null
    const paged = count.value > 1
    return {
      code,
      pos: paged ? `${index.value + 1} / ${count.value}` : '',
      prevCode: paged ? codeOf(at(index.value - 1)!) : null,
      nextCode: paged ? codeOf(at(index.value + 1)!) : null,
    }
  })
  watch(count, (n) => {
    if (index.value === null) return
    if (n === 0) index.value = null
    else if (index.value >= n) index.value = n - 1
  })
  return {
    index,
    current,
    sheet,
    open: (i: number) => {
      index.value = i
    },
    close: () => {
      index.value = null
    },
    page: (step: 1 | -1) => {
      if (index.value === null || count.value === 0) return
      index.value = (index.value + step + count.value) % count.value
    },
  }
}
