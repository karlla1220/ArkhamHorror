// The reviewers' 0.2 s logger, as a check over each window's recorded samples.

// The table status every window shows: whom the turn indicator names, what it
// says, and which tabs run the busy light.
export const signature = (s) => JSON.stringify([s.turn?.code, s.turn?.text, s.busyTabs])

// A table status that comes back right after a newer one replaced it: the
// window showed an older state again (a flicker).
// shortcut: flags A→B→A only when B lasted under 1 s; a slow revisit is
// legitimate play (the same seat asked the same thing twice). Key the states to
// the engine step if a slower regression ever slips through.
export function wentBack(trace, flickerMs = 1000) {
  const sigs = trace.map((e) => ({ t: e.t, sig: signature(e.s) })).filter((e, k, all) => k === 0 || e.sig !== all[k - 1].sig)
  const found = []
  for (let k = 2; k < sigs.length; k++) {
    const [a, b, c] = [sigs[k - 2], sigs[k - 1], sigs[k]]
    if (a.sig === c.sig && c.t - b.t < flickerMs) found.push({ at: b.t, shown: b.sig, backTo: a.sig })
  }
  return found
}
