// The round 41–46 review flow as one run: The Gathering, Roland (lead), Daisy
// and Wendy, each in their own window.
//   fight → Lita's reaction from Daisy → attack of opportunity with damage
//   assignment → end turns → enemy phase → upkeep → mythos with an agenda
//   advance and three encounter reveals → round 2 → an undo from Wendy's seat
// Moves click what a player would click. The engine is read only to wait for it
// and to check its side; every screen check reads all three windows.
import { id, surface, tokens, enemy, thumb, everyWindow, ringEverywhere, expectEngine, soak, encounterDraw, recordShown, shown } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

// Fixed ids so a card made here is the same card on every run.
const CARDS = {
  ghoulPriest: id(1), lita: id(2), guardDog: id(3),
  ghoulMinion: id(11), swarmOfRats: id(12), graspingHands: id(13),
}

// Debug setup, sent through the API before any window opens. Each line is one
// message the in-game debug tools could send.
export async function setup({ engine, debug }) {
  const g = await engine.get()
  const agenda = Object.keys(g.agendas)[0]
  const C = CARDS
  for (const m of [
    debug.createCard(C.ghoulPriest, '01116'), debug.placeCard('c01001', C.ghoulPriest), // spawns engaged with Roland (prey: highest combat)
    debug.createCard(C.lita, '01117'), debug.placeCard('c01002', C.lita), // Daisy controls Lita: her reaction answers Roland's attack
    debug.createCard(C.guardDog, '01021'), debug.placeCard('c01001', C.guardDog), // something to soak damage, so attacks ask for assignment
    debug.doom(agenda, 2), // agenda 1 is 2/3: the mythos doom advances it
    // Encounter deck top, drawn in player order: Roland, Daisy, Wendy.
    debug.createCard(C.graspingHands, '01162'), debug.toEncounterTop(C.graspingHands),
    debug.createCard(C.swarmOfRats, '01159'), debug.toEncounterTop(C.swarmOfRats),
    debug.createCard(C.ghoulMinion, '01160'), debug.toEncounterTop(C.ghoulMinion),
    // Chaos tokens in draw order: Roland's fight (4+1 Lita vs 4), Wendy's Grasping Hands (4 vs 3).
    debug.forceTokens(['Zero', 'Zero']),
  ]) await engine.raw(m)
}

export const steps = [
  {
    name: "Roland's turn: every window names Roland; a reload of Roland's window shows the same turn",
    run: async (c) => {
      await c.decides('roland')
      await c.reloadSame('roland')
    },
  },
  {
    name: 'Roland: Fight → Ghoul Priest → basic attack; the test shows in every window',
    run: async (c) => {
      const p = c.page('roland')
      await p.click('[data-dock-category="fight"]')
      await p.click(thumb((await enemy(c, '01116')).id))
      await p.locator('.action-picker-backdrop .wide-tile', { hasText: '기본 공격' }).click()
      await everyWindow(c, 'the skill test', (s) => surface(s, 'skillTest'))
      await c.reloadSame('roland')
    },
  },
  {
    name: "Roland: start the test (forced 0: 5 vs 4) → success stamp in every window; Daisy's reload keeps it",
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      await c.reloadSame('daisy')
    },
  },
  {
    name: "Roland: apply results → Daisy decides Lita's reaction; every window names Daisy",
    shot: 'lita',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.decides('daisy')
    },
  },
  {
    name: 'Daisy: Lita Chantler reaction → Roland decides again',
    run: async (c) => {
      await c.answer('daisy', (p) => p.locator('.skill-test-focus-wrapper .st-reaction-list .wide-tile', { hasText: '리타' }))
      await c.decides('roland')
      return expectEngine(c, 'Ghoul Priest damage (1 + Lita 1)', tokens(await enemy(c, '01116'), 'Damage'), 2)
    },
  },
  {
    name: 'Roland: Resource → attack of opportunity asks the attack order',
    run: async (c) => {
      await c.answer('roland', '[data-dock-category="resource"]')
      await c.decides('roland')
      await c.until("the attack-order prompt in Roland's window", async () => !!surface(await c.read('roland'), 'targetPrompt'))
    },
  },
  {
    name: 'Roland: Ghoul Priest attacks → damage assignment; threat ring in every window',
    shot: 'aoo-ring',
    run: async (c) => {
      await c.answer('roland', (p) => p.locator('.target-prompt-bar .wide-tile', { hasText: '구울 사제' }))
      await c.until("damage assignment in Roland's window", async () => !!surface(await c.read('roland'), 'damageAssignment'))
      await ringEverywhere(c)
      await c.reloadSame('roland')
    },
  },
  {
    name: 'Roland: 1 damage → Guard Dog, 1 damage + 2 horror → Roland; Guard Dog reaction offered',
    run: async (c) => {
      await soak(c, 'roland', [['asset', 'damage'], ['investigator', 'damage'], ['investigator', 'horror'], ['investigator', 'horror']])
      await c.until("Guard Dog's reaction in Roland's window", async () => !!surface(await c.read('roland'), 'triggers'))
    },
  },
  {
    name: 'Roland: Guard Dog reaction → back to his turn',
    run: async (c) => {
      await c.answer('roland', (p) => p.locator('.reaction-stack-panel .wide-tile', { hasText: '경비견' }))
      await c.decides('roland')
      return expectEngine(c, 'Ghoul Priest damage (+1 Guard Dog)', tokens(await enemy(c, '01116'), 'Damage'), 3)
    },
  },
  {
    name: 'Roland: end turn → the lead choice of who goes next, in every window',
    run: async (c) => {
      await c.answer('roland', '.cmd-btn--end-turn')
      await c.decides('roland')
      // Everyone sees the lead's choice; only the lead's copy answers it.
      await everyWindow(c, 'the lead choice', (s) => surface(s, 'genericChoice'))
    },
  },
  {
    name: 'Roland picks Daisy → Daisy ends her turn → Wendy ends hers',
    run: async (c) => {
      await c.answer('roland', (p) => p.locator('.gc-backdrop .gc-portrait-tile', { hasText: '데이지' }))
      await c.decides('daisy')
      await c.answer('daisy', '.cmd-btn--end-turn')
      await c.decides('wendy')
      await c.answer('wendy', '.cmd-btn--end-turn')
    },
  },
  {
    name: 'Enemy phase: Ghoul Priest attacks Roland; threat ring in every window',
    shot: 'enemy-phase',
    run: async (c) => {
      await c.decides('roland')
      await c.answer('roland', (p) => p.locator('.target-prompt-bar .wide-tile', { hasText: '구울 사제' }))
      await ringEverywhere(c)
    },
  },
  {
    name: 'Roland: 1 damage → Guard Dog, 1 damage + 2 horror → Roland, skips Guard Dog',
    run: async (c) => {
      await soak(c, 'roland', [['asset', 'damage'], ['investigator', 'damage'], ['investigator', 'horror'], ['investigator', 'horror']])
      // The upkeep that follows: what each window shows, in order (checked in the next step).
      await recordShown(c)
      await c.answer('roland', '.reaction-stack-panel .skip-trigger-btn')
      const roland = (await c.engine.get()).investigators.c01001
      return expectEngine(c, 'Roland damage/horror', `${tokens(roland, 'Damage')}/${tokens(roland, 'Horror')}`, '2/4')
    },
  },
  {
    name: "Upkeep: each drawer's spotlight; then the mythos doom puts the agenda spotlight in every window",
    shot: 'agenda',
    run: async (c) => {
      for (const n of c.names) {
        await c.until(`${n}'s upkeep draw spotlight`, async () => !!surface(await c.read(n), 'drawSpotlight'))
        /* The spotlight takes its draw row's place in log order (lockQueue.ts): the upkeep
         * phase scene and the draw row have played, the rows logged after it have not. */
        const seen = await shown(c, n)
        const at = seen.indexOf('spotlight')
        const upkeep = seen.findIndex((x) => x.includes('정리'))
        if (upkeep < 0 || upkeep > at || !seen[at - 1]?.includes('뽑음'))
          throw new Error(`${n}: the spotlight is not right after the upkeep draw row: ${JSON.stringify(seen)}`)
        await c.page(n).click('.spotlight .spotlight__ok')
        await c.page(n).mouse.move(2, 898)
      }
      await c.decides('roland')
      // The upkeep's log rows play first; the agenda spotlight waits for them.
      await everyWindow(c, 'the agenda spotlight', (s) => surface(s, 'agendaAct'), 40000)
      await c.reloadSame('roland')
    },
  },
  {
    name: "Roland resolves the agenda and picks 'each discards at random' (2 horror would defeat him)",
    run: async (c) => {
      await c.answer('roland', '.aas-backdrop .aas-resolve-btn')
      await c.until('the agenda choice', async () => (await c.page('roland').locator('.aas-backdrop .aas-choice-btn').count()) === 2)
      await c.answer('roland', (p) => p.locator('.aas-backdrop .aas-choice-btn').nth(1))
      const roland = (await c.engine.get()).investigators.c01001
      return expectEngine(c, 'Roland horror (no +2)', tokens(roland, 'Horror'), 4)
    },
  },
  {
    name: "Roland draws Ghoul Minion: every window shows the reveal and closes it with 계속; his reload drops the reveal but the log tail names the card",
    shot: 'reveal-roland',
    run: (c) => encounterDraw(c, 'roland', '구울 하수인', { reload: true }),
  },
  {
    name: 'Daisy draws Swarm of Rats: same; the 계속 cue only where a choice waits',
    run: async (c) => {
      await c.decides('daisy', 30000)
      return encounterDraw(c, 'daisy', '들끓는 쥐 떼')
    },
  },
  {
    name: 'Wendy draws Grasping Hands: same; her agility test shows in every window',
    run: async (c) => {
      await c.decides('wendy', 30000)
      const note = await encounterDraw(c, 'wendy', '움켜쥐는 손')
      await everyWindow(c, 'the agility test', (s) => surface(s, 'skillTest'))
      return note
    },
  },
  {
    name: "Wendy: start the test (forced 0: 4 vs 3) → her own reaction (discard to redraw) is offered",
    run: async (c) => {
      await c.answer('wendy', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until("Wendy's reaction in her test", async () => (await c.page('wendy').locator('.st-reaction-list .wide-tile').count()) > 0)
    },
  },
  {
    name: 'Wendy skips it → success stamp in every window',
    run: async (c) => {
      await c.answer('wendy', '.skill-test-focus-wrapper .st-skip-btn')
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      await c.decides('wendy')
    },
  },
  {
    name: 'Wendy applies it → round 2: the lead choice in every window',
    shot: 'round-2',
    run: async (c) => {
      await c.answer('wendy', '.skill-test-focus-wrapper .st-primary-btn')
      await c.decides('roland', 30000)
      await everyWindow(c, 'the lead choice', (s) => surface(s, 'genericChoice'), 30000)
      return expectEngine(c, 'phase', (await c.engine.get()).phase, 'InvestigationPhase')
    },
  },
  {
    name: "Wendy undoes from the menu: every window is back on Wendy's test, nothing from round 2 stays",
    shot: 'undo',
    run: async (c) => {
      const before = (await c.engine.get()).scenarioSteps
      const t0 = Date.now()
      const p = c.page('wendy')
      // shortcut: a mouse click at the button's centre, as a user clicks; Playwright's
      // own click reports the headlessui wrapper as covering it although the
      // browser's hit test lands on the button. Revisit if the menu changes.
      const box = await p.getByRole('button', { name: '되돌리기' }).first().boundingBox()
      await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await p.locator('.menu-items button', { hasText: '되돌리기' }).first().click()
      await c.until('the undo to reach the engine', async () => (await c.engine.get()).scenarioSteps < before || 'not yet')
      await c.decides('wendy')
      await everyWindow(c, "Wendy's test", (s) => surface(s, 'skillTest'))
      await c.sleep(2000) // let anything left over from the undone timeline show itself
      // From the moment a window named Wendy again, it never shows the undone
      // round: no lead choice, no reveal, no turn indicator back on Roland.
      for (const n of c.names) {
        const trace = await c.trace(n, t0)
        const back = trace.findIndex((e) => e.s.turn?.code === '01005')
        if (back === -1) throw new Error(`${n} never named Wendy after the undo`)
        const stale = trace.slice(back).find((e) => surface(e.s, 'genericChoice') || surface(e.s, 'cardReveal') || e.s.turn?.code !== '01005')
        if (stale) throw new Error(`${n} showed the undone timeline after the undo: ${JSON.stringify(stale.s)}`)
      }
    },
  },
  {
    name: 'Wendy applies again → round 2 again → Roland picks himself → his round-2 turn in every window',
    shot: 'round-2-turn',
    run: async (c) => {
      await c.answer('wendy', '.skill-test-focus-wrapper .st-primary-btn')
      await c.decides('roland', 30000)
      await everyWindow(c, 'the lead choice', (s) => surface(s, 'genericChoice'), 30000)
      await c.answer('roland', (p) => p.locator('.gc-backdrop .gc-portrait-tile', { hasText: '로랜드' }))
      await c.decides('roland')
      await everyWindow(c, 'no focus screen', (s) => s.surfaces.length === 0)
      const g = await c.engine.get()
      return expectEngine(c, 'Roland actions', `${g.phase} ${g.investigators.c01001.remainingActions}`, 'InvestigationPhase 3')
    },
  },
]
