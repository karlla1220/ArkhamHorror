// Key lists for a TransitionGroup's slot; see GroupItem.vue.

/** `next`, or `prev` when it holds the same keys in the same order: a computed that
 *  returns this changes, and so triggers, only when the list does. */
export function sameKeys<T>(prev: readonly T[] | undefined, next: T[]): T[] {
  return prev && prev.length === next.length && prev.every((k, i) => k === next[i]) ? (prev as T[]) : next
}

/** `next`, or `prev` when it is the same value (by JSON): for a computed object read by a
 *  TransitionGroup's own props, which re-render it whenever they are a new object. */
export function sameJson<T>(prev: T | undefined, next: T): T {
  return prev !== undefined && JSON.stringify(prev) === JSON.stringify(next) ? prev : next
}
