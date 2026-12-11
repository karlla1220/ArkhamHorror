// Playback of new log rows, the cases no other scenario reaches: a clue found (with
// the test that found it as its cause, and rings where the cards are), a treachery
// drawn and an enemy spawned (their cards in the threat ring), damage taken (the
// investigator's card and HUD portrait in the threat ring), a move (the hovered ring),
// doom placed on the agenda (the threat ring in the top bar), an investigator resigning
// (a scene), and the agenda advancing (a scene in the threat tone, then its spotlight).
// The damage and the move sit their 재생 모달 beside the place on the map.
// Every window must play each row; a reload never replays one. The moments the rings
// show are shot from one window as they play (<step>-<label>-<seat>.png).
import { id, surface, everyWindow, revealSeen, soak } from '../steps.mjs'

const FROZEN_IN_FEAR = id(901)
const SWARM_OF_RATS = id(902)
const HALLWAY = id(903)

export const fixture = 'gathering-3p.json'

export async function setup({ debug, engine }) {
  const g = await engine.get()
  for (const m of [
    debug.doom(Object.keys(g.agendas)[0], 2), // agenda 1 is 2/3: one more doom fills it
    debug.forceTokens(['PlusOne']), // Roland's investigation of the Study passes
  ]) await engine.raw(m)
}

// Every distinct state of the big centre card, recorded in the page as it plays.
const RECORD = () => {
  const RINGS = [
    '.location-cards .highlighted', '.enemy--highlighted', '.enemy--playing-threat', '.ability-target',
    '.engaged-enemy-thumb--highlighted', '.engaged-enemy-thumb--playing-threat', '.card--hub-highlighted',
    '.hud-slot-cell--hub-highlighted', '.hud-threat-card--playing-threat', '.stb-card-pill--highlighted',
    '.stb-card-pill--playing-threat', '.investigator--highlighted', '.investigator--playing-threat',
    '.hud-identity--highlighted', '.hud-identity--playing-threat',
  ].join(', ')
  // The rings this scenario asks for by name.
  const MARKS = [
    '.hud-threat-card--playing-threat', '.enemy--playing-threat', '.engaged-enemy-thumb--playing-threat',
    '.investigator--playing-threat', '.hud-identity--playing-threat', '.investigator--highlighted',
    '.location-cards .highlighted', '.stb-card-pill--playing-threat',
  ]
  window.__played = []
  let last = ''
  clearInterval(window.__playedTimer)
  window.__playedTimer = setInterval(() => {
    const a = document.querySelector('.action-announcer')
    if (!a) return
    const text = (sel) => (a.querySelector(sel)?.innerText ?? '').replace(/\s+/g, ' ').trim()
    const s = {
      kinds: [...a.classList].filter((k) => k.startsWith('action-announcer--')).map((k) => k.slice(18)).sort().join(' '),
      verb: text('.action-announcer__verb'),
      sentence: text('.action-announcer__sentence'),
      cause: text('.action-announcer__cause'),
      // The board rings a playing row's places itself (useBoardHighlight's playing set).
      rings: document.querySelectorAll(RINGS).length,
      marks: MARKS.filter((m) => document.querySelector(m)),
      // Where the 재생 모달 sits: beside the copy holding the anchor name (just below or
      // above it, overlapping it sideways), else in the middle.
      at: (() => {
        const anchor = [...document.querySelectorAll('.playback-anchor')]
          .find((e) => getComputedStyle(e).anchorName === '--playback-target')
        if (!anchor) return 'middle'
        const m = a.getBoundingClientRect()
        const t = anchor.getBoundingClientRect()
        const beside = m.left < t.right && m.right > t.left && (Math.abs(m.top - t.bottom) < 30 || Math.abs(m.bottom - t.top) < 30)
        return beside ? `beside ${anchor.closest('.location-cards-container') ? 'map' : 'elsewhere'}` : 'away'
      })(),
    }
    const key = JSON.stringify(s)
    if (key !== last) window.__played.push(s)
    last = key
  }, 25)
}
const record = (c) => Promise.all(c.names.map((n) => c.page(n).evaluate(RECORD)))
const played = (c, n) => c.page(n).evaluate(() => window.__played ?? [])

// Wait until every window has played a row matching `test`; returns what each played.
async function playedEverywhere(c, what, test, timeout = 30000) {
  return c.until(`every window to play ${what}`, async () => {
    const all = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, await played(c, n)])))
    const missing = c.names.filter((n) => !all[n].some(test))
    return missing.length === 0 ? all : `${missing.join(',')} not yet; ${missing.map((n) => JSON.stringify(all[n].slice(-3))).join(' | ')}`
  }, timeout)
}

// Shoot one window the moment it plays a row with every one of `marks` on the board
// (a mark may be a selector list: any of them).
async function shootWhen(c, seat, label, marks, timeout = 30000) {
  await c.page(seat).waitForFunction(
    (sels) => document.querySelector('.action-announcer') && sels.every((m) => document.querySelector(m)),
    marks, { timeout, polling: 30 },
  )
  await c.sleep(300) // past the big card's fade-in
  const [path] = await c.shot(label, [seat])
  // The same moment without the big card, which sits over the map's middle.
  const board = path.replace(/\.png$/, '-board.png')
  await c.page(seat).screenshot({ path: board, style: '.action-announcer, .action-announcer__dim { visibility: hidden !important; }' })
  return `${path} ${board}`
}

// A row every window plays with `marks` on its board (the seats in `where`, all by default).
async function markedEverywhere(c, what, marks, where = c.names) {
  return c.until(`${what} in ${where.join(',')}`, async () => {
    const all = Object.fromEntries(await Promise.all(where.map(async (n) => [n, await played(c, n)])))
    const missing = where.filter((n) => !all[n].some((s) => marks.every((m) => s.marks.includes(m))))
    return missing.length === 0 || `${missing.join(',')}: ${missing.map((n) => JSON.stringify(all[n].map((s) => [s.sentence, s.marks]).slice(-4))).join(' | ')}`
  }, 30000)
}

// The 재생 모달 sat beside the row's place on the map, in every window that played it with `marks`.
async function besideOnMap(c, what, marks) {
  const all = await Promise.all(c.names.map((n) => played(c, n)))
  const away = c.names.filter((n, k) => !all[k].some((s) => marks.every((m) => s.marks.includes(m)) && s.at === 'beside map'))
  if (away.length) throw new Error(`${what}: the 재생 모달 not beside its place on the map in ${away}: ${away.map((n) => JSON.stringify(all[c.names.indexOf(n)].map((s) => [s.sentence, s.at]))).join(' | ')}`)
}

// A debug-placed encounter card is drawn as at the table: it plays, then each window's reveal closes.
async function placed(c, seat, cardId, code, marks, label, title) {
  await record(c)
  const shot = shootWhen(c, seat, label, marks)
  await c.engine.raw({ tag: 'CreateCard', contents: [cardId, code] })
  await c.engine.raw({ tag: 'DebugPlaceCard', contents: [`c${{ roland: '01001', daisy: '01002', wendy: '01005' }[seat]}`, cardId] })
  const [path] = await Promise.all([shot, revealSeen(c, seat, title)])
  return path
}

export const steps = [
  {
    name: "Roland investigates the Study (forced +1) → every window plays the clue found, caused by the investigation, with rings",
    shot: 'clue',
    run: async (c) => {
      await c.decides('roland')
      await record(c)
      const p = c.page('roland')
      await p.click('[data-dock-category="investigate"]')
      await p.locator('.action-picker-backdrop .wide-tile').first().click()
      await everyWindow(c, 'the skill test', (s) => surface(s, 'skillTest'))
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn') // start: 4 vs 2
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn') // apply
      const all = await playedEverywhere(c, 'the clue found', (s) => s.sentence.includes('단서') && s.sentence.includes('발견'))
      const clue = (n) => all[n].find((s) => s.sentence.includes('단서') && s.sentence.includes('발견'))
      const bad = c.names.filter((n) => !clue(n).cause.includes('성공') || clue(n).rings === 0)
      if (bad.length) throw new Error(`clue row without its cause or rings in ${bad}: ${bad.map((n) => JSON.stringify(clue(n))).join(' | ')}`)
      await c.decides('roland')
      // A reload plays nothing: the rows are history to a page that just opened. The
      // recorder starts with the page, so a replay would be caught.
      await c.page('daisy').addInitScript(RECORD)
      await c.reloadSame('daisy')
      const replayed = (await played(c, 'daisy')).length
      if (replayed) throw new Error(`Daisy's reload replayed ${replayed} rows`)
    },
  },
  {
    name: 'Roland draws Frozen in Fear → the drawn card, in his threat area, plays in the threat ring',
    run: async (c) => {
      const MARK = '.hud-threat-card--playing-threat'
      const path = await placed(c, 'roland', FROZEN_IN_FEAR, '01164', [MARK], 'treachery', '')
      await markedEverywhere(c, 'the treachery drawn in the threat ring', [MARK], ['roland'])
      return `shot ${path}`
    },
  },
  {
    name: 'A Swarm of Rats spawns engaged with Daisy → the enemy plays in the threat ring in every window',
    run: async (c) => {
      const ENEMY = '.enemy--playing-threat, .engaged-enemy-thumb--playing-threat'
      const path = await placed(c, 'daisy', SWARM_OF_RATS, '01159', [ENEMY], 'spawn', '')
      await c.until('every window to ring the spawned enemy', async () => {
        const all = await Promise.all(c.names.map((n) => played(c, n)))
        const bad = c.names.filter((n, k) => !all[k].some((s) => s.marks.some((m) => m.includes('playing-threat') && (m.includes('enemy')))))
        return bad.length === 0 || bad.join(',')
      }, 30000)
      return `shot ${path}`
    },
  },
  {
    name: 'Roland takes 1 damage → his card on the map and his HUD portrait play in the threat ring',
    run: async (c) => {
      await record(c)
      const marks = ['.investigator--playing-threat', '.hud-identity--playing-threat']
      const shot = shootWhen(c, 'roland', 'damage', marks)
      await c.engine.raw({ tag: 'InvestigatorMessage', contents: { tag: 'InvestigatorAssignDamage_', contents: ['c01001', { tag: 'GameSource' }, { tag: 'DamageDirect' }, 1, 0] } })
      await soak(c, 'roland', [['investigator', 'damage']])
      const path = await shot
      await markedEverywhere(c, 'the damage on his card and portrait', marks, ['roland'])
      await markedEverywhere(c, 'the damage on his card', ['.investigator--playing-threat'])
      await besideOnMap(c, 'the damage', ['.investigator--playing-threat'])
      return `shot ${path}`
    },
  },
  {
    name: 'Roland moves to a Hallway → the move plays in the hovered ring on him and the place',
    run: async (c) => {
      await c.engine.raw({ tag: 'CreateCard', contents: [HALLWAY, '01112'] })
      await c.engine.raw({ tag: 'DebugPlaceCard', contents: ['c01001', HALLWAY] })
      const { id: hallway } = await c.until('the Hallway in play', async () =>
        Object.values((await c.engine.get()).locations).find((l) => l.cardCode === 'c01112') ?? 'not yet')
      await record(c)
      const marks = ['.investigator--highlighted', '.location-cards .highlighted']
      const shot = shootWhen(c, 'roland', 'move', marks)
      await c.engine.raw({
        tag: 'Move',
        contents: {
          moveSource: { tag: 'GameSource' }, moveTarget: { tag: 'InvestigatorTarget', contents: 'c01001' },
          moveDestination: { tag: 'ToLocation', contents: hallway }, moveMeans: 'Direct',
          moveCancelable: false, movePayAdditionalCosts: false, moveAfter: [],
        },
      })
      const path = await shot
      await markedEverywhere(c, 'the move in the hovered ring', marks)
      await besideOnMap(c, 'the move', marks)
      return `shot ${path}`
    },
  },
  {
    name: 'Wendy resigns → every window plays her leaving as a scene, without a defeat stamp',
    shot: 'resign',
    run: async (c) => {
      await record(c)
      await c.engine.raw({ tag: 'InvestigatorMessage', contents: { tag: 'InvestigatorResigned_', contents: 'c01005' } })
      const all = await playedEverywhere(c, "Wendy's resignation as a scene", (s) => s.kinds.includes('scene') && s.sentence.includes('탈락'))
      const out = (n) => all[n].find((s) => s.kinds.includes('scene') && s.sentence.includes('탈락'))
      const stamped = c.names.filter((n) => out(n).kinds.includes('defeat'))
      if (stamped.length) throw new Error(`a resignation stamped as a defeat in ${stamped}`)
    },
  },
  {
    name: 'Doom placed on the agenda → every window plays it with a ring on the agenda card; the agenda then advances as a scene before its spotlight',
    shot: 'agenda',
    run: async (c) => {
      await record(c)
      const g = await c.engine.get()
      const agenda = Object.keys(g.agendas)[0]
      const doomShot = shootWhen(c, 'roland', 'doom', ['.stb-card-pill--playing-threat'])
      await c.engine.raw({ tag: 'TokenMessage', contents: { tag: 'PlaceTokens_', contents: [{ tag: 'GameSource' }, { tag: 'AgendaTarget', contents: agenda }, 'Doom', 1] } })
      const doom = await playedEverywhere(c, 'the doom placed', (s) => s.sentence.includes('파멸'))
      const unringed = c.names.filter((n) => !doom[n].find((s) => s.sentence.includes('파멸')).marks.includes('.stb-card-pill--playing-threat'))
      if (unringed.length) throw new Error(`doom row without the threat ring on the agenda in ${unringed}`)
      const shots = [await doomShot]
      const advanceShot = shootWhen(c, 'roland', 'agenda-advance', ['.action-announcer--threat'])
      await c.engine.raw({ tag: 'AdvanceAgendaIfThresholdSatisfied' })
      // The clock running down: the scene takes the threat tone.
      await playedEverywhere(c, 'the agenda advancing as a scene in the threat tone', (s) => s.kinds.includes('scene') && s.kinds.includes('threat') && s.sentence.includes('진행'))
      shots.push(await advanceShot)
      await everyWindow(c, 'the agenda spotlight after the scene', (s) => surface(s, 'agendaAct'), 30000)
      return `shots ${shots.join(' ')}`
    },
  },
]
