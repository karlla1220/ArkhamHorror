/* The next game state with every part equal to the previous one's swapped for the
 * previous object. A GameUpdate carries the whole state, freshly decoded, so without
 * this every prop and computed that reads a card, a location or an investigator sees a
 * new object and the whole board re-renders for one resource. With it, Vue's identity
 * checks (props, computed results, shallowRef) stop at what did not change.
 *
 * Only plain objects and arrays are walked (what the JSON decoder builds); anything
 * else is taken from `next`. Key order counts: a record whose keys come in another
 * order is new, since the board iterates records in their order. */
export function shareUnchanged<T>(prev: unknown, next: T): T {
  return share(prev, next) as T
}

const plain = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === Array.prototype || proto === null
}

function share(prev: unknown, next: unknown): unknown {
  if (Object.is(prev, next) || !plain(prev) || !plain(next)) return next
  if (Array.isArray(prev) !== Array.isArray(next)) return next
  if (Array.isArray(next)) {
    const p = prev as unknown as unknown[]
    let same = p.length === next.length
    const out = next.map((v, i) => {
      const s = share(p[i], v)
      if (s !== p[i]) same = false
      return s
    })
    return same ? prev : out
  }
  const pk = Object.keys(prev)
  const nk = Object.keys(next)
  let same = pk.length === nk.length
  const out: Record<string, unknown> = {}
  nk.forEach((k, i) => {
    const s = share(prev[k], next[k])
    if (pk[i] !== k || s !== prev[k]) same = false
    out[k] = s
  })
  return same ? prev : out
}
