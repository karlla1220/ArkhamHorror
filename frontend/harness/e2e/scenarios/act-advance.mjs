// The act objective met and advanced: each investigator holds 2 clues (the
// 6 that Trapped asks of three players), every window offers the objective,
// Daisy spends them from her own window during Roland's turn, and every window
// shows the act's spotlight until it is resolved and the house opens up.
import { surface, everyWindow, expectEngine, agreeEverywhere } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

export async function setup({ engine, debug }) {
  for (const i of ['c01001', 'c01002', 'c01005']) await engine.raw(debug.investigatorTokens(i, 'Clue', 2))
}

const objective = (p) => p.locator('.reaction-stack-panel .wide-tile--tone-objective', { hasText: '갇히다' })

export const steps = [
  {
    name: "Roland's turn: every window offers the objective (Trapped) in its fast window; Wendy's reload keeps it",
    run: async (c) => {
      const all = await agreeEverywhere(c)
      const wrong = c.names.filter((n) => all[n].turn?.code !== c.code('roland'))
      if (wrong.length) throw new Error(`${wrong} do not name Roland`)
      await c.until('the objective in every window', async () => {
        const counts = await Promise.all(c.names.map((n) => objective(c.page(n)).count()))
        return counts.every((k) => k === 1) || JSON.stringify(counts)
      })
      await c.reloadSame('wendy')
    },
  },
  {
    name: "Daisy spends the group's clues on the objective → the act spotlight in every window; reloads keep it",
    shot: 'act',
    run: async (c) => {
      await c.answer('daisy', objective)
      await everyWindow(c, 'the act spotlight', (s) => surface(s, 'agendaAct'), 30000)
      await c.reloadSame('roland')
      await c.reloadSame('daisy')
      const g = await c.engine.get()
      return expectEngine(c, 'clues left on investigators', Object.values(g.investigators).map((i) => i.tokens.find(([k]) => k === 'Clue')?.[1] ?? 0).join(), '0,0,0')
    },
  },
  {
    name: 'Roland (the lead) resolves it → the Study is gone, everyone is in the Hallway, act 2 is up in every window, back on his turn; Wendy\'s reload shows the new board',
    shot: 'hallway',
    run: async (c) => {
      await c.answer('roland', '.aas-backdrop .aas-resolve-btn')
      await c.decides('roland', 30000)
      await everyWindow(c, 'no act spotlight', (s) => !surface(s, 'agendaAct'), 30000)
      // Once the act's log rows have played, every window shows act 2 (The Barrier).
      for (const n of c.names) {
        await c.until(`${n} to show act 2`, async () => (await c.settled(n)).board.top.includes('장벽') || 'not yet')
      }
      await c.reloadSame('wendy')
      // Product bug: the Study leaves through the map's transition-group with Roland's
      // frozen token still named investigator-<id>, while the Hallway's copy takes the
      // same name, so Chrome aborts the move's view transition. Clearing the names in the
      // leaving location (Scenario.vue beforeLeave) fixes it.
      c.flagErrors(/duplicate view-transition-name: investigator-/, 'the removed Study keeps its investigator view-transition-name while it leaves: duplicate name, the move\'s view transition aborts')
      const g = await c.engine.get()
      const hallway = Object.values(g.locations).find((l) => l.cardCode === 'c01112')
      const where = [...new Set(Object.values(g.investigators).map((i) => i.placement?.contents ?? i.location))]
      return expectEngine(c, 'act / Study in play / where the investigators are',
        `${Object.keys(g.acts).join()} / ${Object.values(g.locations).some((l) => l.cardCode === 'c01111')} / ${where.join() === hallway?.id ? 'Hallway' : where.join()}`,
        'c01109 / false / Hallway')
    },
  },
]
