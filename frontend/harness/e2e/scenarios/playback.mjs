// Playback of new log rows, the cases no other scenario reaches: a clue found (with
// the test that found it as its cause, and rings where the cards are), doom placed on
// the agenda (ringed in the top bar), an investigator resigning (a scene), and the
// agenda advancing (a scene, then its spotlight). Every window must play each row; a
// reload never replays one.
import { surface, everyWindow } from '../steps.mjs'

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
  ].join(', ')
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
      await c.engine.raw({ tag: 'TokenMessage', contents: { tag: 'PlaceTokens_', contents: [{ tag: 'GameSource' }, { tag: 'AgendaTarget', contents: agenda }, 'Doom', 1] } })
      const doom = await playedEverywhere(c, 'the doom placed', (s) => s.sentence.includes('파멸'))
      const unringed = c.names.filter((n) => doom[n].find((s) => s.sentence.includes('파멸')).rings === 0)
      if (unringed.length) throw new Error(`doom row without a ring on the agenda in ${unringed}`)
      await c.engine.raw({ tag: 'AdvanceAgendaIfThresholdSatisfied' })
      await playedEverywhere(c, 'the agenda advancing as a scene', (s) => s.kinds.includes('scene') && s.sentence.includes('진행'))
      await everyWindow(c, 'the agenda spotlight after the scene', (s) => surface(s, 'agendaAct'), 30000)
    },
  },
]
