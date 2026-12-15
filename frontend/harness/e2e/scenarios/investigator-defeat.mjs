// An investigator defeated by damage, and the table playing on: Roland starts
// one damage short of his health with a Ghoul Minion engaged; taking a resource
// provokes its attack of opportunity, which defeats him. His window and the
// others must agree on who decides next, and the game goes on without him.
import { id, surface, tokens, enemy, everyWindow, expectEngine, agreeEverywhere, endTurn } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const GHOUL_MINION = id(31)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.investigatorTokens('c01001', 'Damage', 8), // health 9: the next damage defeats him
    debug.createCard(GHOUL_MINION, '01160'), debug.placeCard('c01001', GHOUL_MINION), // spawns engaged with Roland
  ]) await engine.raw(m)
}

export const steps = [
  {
    name: "Roland's turn: every window names Roland, the Ghoul Minion is engaged with him",
    run: async (c) => {
      await c.decides('roland')
      return expectEngine(c, 'Ghoul Minion engaged with', (await enemy(c, '01160'))?.placement?.contents, 'c01001')
    },
  },
  {
    name: 'Roland: Resource → the attack of opportunity asks the attack order',
    run: async (c) => {
      await c.answer('roland', '[data-dock-category="resource"]')
      await c.decides('roland')
      await c.until("the attack-order prompt in Roland's window", async () => !!surface(await c.read('roland'), 'targetPrompt'))
    },
  },
  {
    name: 'Roland picks the Ghoul Minion → damage assignment for 1 damage and 1 horror; threat ring in every window',
    run: async (c) => {
      await c.answer('roland', (p) => p.locator('.target-prompt-bar .wide-tile, .target-prompt-stage .wide-tile', { hasText: '구울 하수인' }))
      await c.until("damage assignment in Roland's window", async () => !!surface(await c.read('roland'), 'damageAssignment'))
      await everyWindow(c, "the attacker's threat ring", (s) => s.attacking === 1)
    },
  },
  {
    name: 'Roland takes both (damage, then horror): 9/9 damage defeats him; Daisy is asked for the new lead, every window names her',
    shot: 'defeated',
    run: async (c) => {
      await c.answer('roland', '.damage-soak-backdrop .recipient-card--investigator .assign-btn--damage')
      await c.answer('roland', '.damage-soak-backdrop .recipient-card--investigator .assign-btn--horror')
      await c.decides('daisy')
      await c.until("the lead choice in Daisy's window", async () => !!surface(await c.read('daisy'), 'genericChoice'), 30000)
      // The others' turn indicator mirrors her choice: it must name the two
      // investigators as her own copy does.
      for (const n of ['roland', 'wendy']) {
        const rows = await c.until(`the choice mirror in ${n}'s turn indicator`, async () => {
          const r = await c.page(n).locator('.turn-indicator__row .turn-indicator__title').allInnerTexts()
          return r.length > 0 ? r : 'no rows'
        })
        if (rows.join() !== '데이지 워커,웬디 애덤스') throw new Error(`${n}'s turn indicator mirrors Daisy's lead choice as ${JSON.stringify(rows)}, not the investigators' names her own modal shows`)
      }
      const view = await c.settled('roland')
      if (view.surfaces.length || view.offered.length) throw new Error(`Roland's window offers ${JSON.stringify([view.surfaces, view.offered])} after his defeat`)
      const roland = (await c.engine.get()).investigators.c01001
      return expectEngine(c, 'Roland defeated / damage', `${roland.defeated} / ${tokens(roland, 'Damage')}`, 'true / 9')
    },
  },
  {
    name: "Roland's window after his defeat: a reload shows the same (Daisy deciding, nothing for him)",
    run: (c) => c.reloadSame('roland'),
  },
  {
    name: 'Daisy makes herself lead → she decides whom the Ghoul Minion engages next, and picks Wendy',
    run: async (c) => {
      await c.answer('daisy', (p) => p.locator('.gc-backdrop .gc-portrait-tile', { hasText: '데이지' }))
      await c.decides('daisy')
      await c.until("the engage prompt in Daisy's window", async () => !!surface(await c.read('daisy'), 'targetPrompt'))
      await c.answer('daisy', (p) => p.locator('.target-prompt-bar .wide-tile, .target-prompt-stage .wide-tile', { hasText: '웬디' }))
      const g = await c.engine.get()
      return expectEngine(c, 'Roland eliminated / lead / Ghoul Minion engaged with',
        `${g.investigators.c01001.eliminated} / ${g.leadInvestigatorId} / ${(await enemy(c, '01160'))?.placement?.contents}`, 'true / c01002 / c01005')
    },
  },
  {
    name: "Play goes on: Daisy's choice of who goes next in every window (Roland's too); she picks Wendy → Wendy's turn everywhere",
    shot: 'next-turn',
    run: async (c) => {
      await c.decides('daisy')
      await everyWindow(c, 'the choice of who goes next', (s) => surface(s, 'genericChoice'))
      await c.answer('daisy', (p) => p.locator('.gc-backdrop .gc-portrait-tile', { hasText: '웬디' }))
      await c.decides('wendy')
      await c.reloadSame('roland')
    },
  },
  {
    name: "Wendy ends her turn → Daisy's turn in every window; the round goes on with two investigators",
    run: async (c) => {
      await endTurn(c, 'wendy')
      await c.decides('daisy')
      await everyWindow(c, 'no focus screen', (s) => s.surfaces.length === 0)
      await agreeEverywhere(c)
      const g = await c.engine.get()
      return expectEngine(c, 'phase / active investigator', `${g.phase} / ${g.activeInvestigatorId}`, 'InvestigationPhase / c01002')
    },
  },
]
