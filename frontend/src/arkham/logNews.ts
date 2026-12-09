import type { LogEntry } from '@/arkham/types/GameLog'

export const logRowSig = (e: LogEntry) => `${e.step}|${JSON.stringify(e.body)}`

/* What a new log brings, against the one seen before (seq -> logRowSig). The engine
 * numbers rows in order, and an undo cuts the log back and numbers what follows again
 * from there. So the rows still as they were are history (`kept` is the last of them),
 * and news is what lies past it; scrollback paged in sits below it. With none of them
 * left (an undo past the whole tail) there is no telling: nothing is news. */
export function logNews(before: ReadonlyMap<number, string>, entries: readonly LogEntry[]) {
  const sigs = new Map(entries.map((e) => [e.seq, logRowSig(e)] as const))
  let kept = -Infinity
  for (const [seq, sig] of sigs) if (seq > kept && before.get(seq) === sig) kept = seq
  const rewound = before.size > 0 && kept === -Infinity
  const fresh = rewound ? [] : [...new Map(entries.filter((e) => e.seq > kept).map((e) => [e.seq, e] as const)).values()]
  return { sigs, kept, rewound, fresh }
}
