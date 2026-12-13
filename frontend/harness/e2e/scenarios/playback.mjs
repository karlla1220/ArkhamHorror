// Playback of new log rows, the cases no other scenario reaches: a clue found (with
// the test that found it as its cause, and rings where the cards are), a treachery
// drawn and an enemy spawned (their cards in the threat ring), damage taken (the
// investigator's card and HUD portrait in the threat ring), a move (the hovered ring),
// doom placed on the agenda (the threat ring in the top bar), an investigator resigning
// (a scene), and the agenda advancing (a scene in the threat tone, then its spotlight).
// The damage and the move sit their 재생 모달 beside the place on the map. An enemy taking
// damage is shot on its own card (PlaybackFx), on the map and as an engaged thumb, one
// hole per damage: shot frame by frame (<label>-<ms>ms.png) and filmed (<label>.webm, and
// <label>-zoom.webm cropped to the card).
// Every window must play each row; a reload never replays one. The moments the rings
// show are shot from one window as they play (<step>-<label>-<seat>.png).
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { id, surface, everyWindow, revealSeen, soak, thumb, investigate } from '../steps.mjs'

const FROZEN_IN_FEAR = id(901)
const SWARM_OF_RATS = id(902)
const HALLWAY = id(903)
const PRIEST_ENGAGED = id(904)
const PRIEST_ON_MAP = id(905)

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


// An attack on an enemy, as the engine deals it.
const dealDamage = (enemyId, n) => ({
  tag: 'DamageMessage',
  contents: {
    tag: 'DealDamage_',
    contents: [{ tag: 'EnemyTarget', contents: enemyId }, {
      damageAssignmentSource: { tag: 'InvestigatorSource', contents: 'c01001' }, damageAssignmentAmount: n,
      damageAssignmentDamageEffect: 'AttackDamageEffect', damageAssignmentDirect: false, damageAssignmentDelayed: false,
    }],
  },
})

const enemyByCard = async (c, cardId) => Object.values((await c.engine.get()).enemies).find((e) => e.cardId === cardId)
// The box an enemy is drawn in: its card on the map, or its thumb beside the one it engages.
const enemyBox = (where, enemyId) => where === 'map' ? `.card-wrapper:has(img.enemy[data-id="${enemyId}"])` : thumb(enemyId)

// Playwright's own ffmpeg (VP9 in and out): trim the film to the moment, and crop a zoom on the card.
const FFMPEG = ['ffmpeg-1013', 'ffmpeg-1011'].map((d) => `${homedir()}/.cache/ms-playwright/${d}/ffmpeg-linux`).find(existsSync)
function cut(src, at, rect, dst, zoom, seconds = 2.4) {
  if (!FFMPEG) return null
  const even = (n) => Math.max(2, Math.round(n / 2) * 2)
  const crop = rect && `crop=${even(rect.width)}:${even(rect.height)}:${even(rect.x)}:${even(rect.y)},scale=iw*${zoom}:ih*${zoom}`
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, at - 0.5)), '-t', String(seconds), '-i', src,
    ...(crop ? ['-vf', crop] : []), '-c:v', 'libvpx-vp9', '-b:v', '3M', dst])
  return dst
}

/* Shoot an enemy for `amount`: every window draws the gunshot on its box with one hole per
 * damage. A fresh window films it; another, at 4x pixels, stops the FX and steps through it
 * for frames. */
async function gunshot(c, where, enemyId, amount, label) {
  const box = enemyBox(where, enemyId)
  const fx = `${box} .playback-fx--gunshot`
  const film = await c.window('roland', { video: true })
  const lens = await c.window('daisy', { scale: 4 })
  await Promise.all([film, lens].map((w) => w.page.waitForSelector(box, { timeout: 30000 })))
  await c.sleep(800) // the new windows settled
  // The frames: the moment the FX mounts, stop every animation in the box and step
  // through them (the row's own clock keeps running: ~1.5 s to shoot in).
  const frames = lens.page.waitForSelector(fx, { timeout: 30000 }).then(async () => {
    const p = lens.page
    await p.evaluate((sel) => document.querySelector(sel).getAnimations({ subtree: true }).forEach((a) => a.pause()), box)
    const r = await p.locator(box).boundingBox()
    // Kept inside the window: on a phone the thumb can sit at its edge.
    const vp = p.viewportSize()
    const x = Math.max(0, r.x - 40)
    const y = Math.max(0, r.y - 30)
    const clip = { x, y, width: Math.min(vp.width, r.x + r.width + 40) - x, height: Math.min(vp.height, r.y + r.height + 30) - y }
    const paths = []
    if (clip.width <= 0 || clip.height <= 0) return paths // the thumb is off this window's screen: no frames
    for (const ms of [120, 270, 460, 1000]) {
      await p.evaluate(([sel, t]) => document.querySelector(sel).getAnimations({ subtree: true }).forEach((a) => { a.currentTime = t }), [box, ms])
      const path = `${c.outDir}/${label}-${ms}ms.png`
      await p.screenshot({ path, clip })
      paths.push(path)
    }
    return paths
  })
  const fired = film.ms() / 1000
  const filmRect = await film.page.locator(box).boundingBox()
  await c.engine.raw(dealDamage(enemyId, amount))
  const holes = Math.min(amount, 5)
  await Promise.all(c.names.map((n) => c.page(n).waitForFunction(([sel, n]) => {
    const el = document.querySelector(sel)
    return el && el.querySelectorAll('.playback-fx__hole').length === n && el.textContent.includes(String(n)) || null
  }, [fx, holes], { timeout: 30000, polling: 30 }).catch(() => { throw new Error(`${n}: no gunshot with ${holes} holes on ${box}`) })))
  await film.page.waitForSelector(fx, { state: 'detached', timeout: 30000 })
  await c.sleep(600)
  const shots = await frames
  await lens.stop()
  const raw = await film.stop(`${label}-full`)
  const pad = 70
  const zoomRect = filmRect && { x: filmRect.x - pad, y: filmRect.y - pad, width: filmRect.width + pad * 2, height: filmRect.height + pad * 2 }
  const videos = [cut(raw, fired, null, `${c.outDir}/${label}.webm`, 1), cut(raw, fired, zoomRect, `${c.outDir}/${label}-zoom.webm`, 3)]
  return [...shots, ...videos.filter(Boolean)]
}

/* Shoot an enemy dead: the damage row plays as a 재생 모달 (the enemy already off the board),
 * then the defeat scene plays the killing shot on its big card -- the row's amount in holes
 * and number -- and only then the stamp. Filmed (<label>.webm, <label>-zoom.webm). */
async function killingShot(c, enemyId, amount, label) {
  const art = '.action-announcer--scene .action-announcer__art-wrap'
  const fx = `${art} .playback-fx--gunshot`
  const film = await c.window('roland', { video: true })
  await film.page.waitForSelector(enemyBox('thumb', enemyId), { timeout: 30000 }).catch(() => film.page.waitForSelector(enemyBox('map', enemyId), { timeout: 30000 }))
  await c.sleep(800)
  // In each window: when the FX mounted, and when the stamp showed with the FX still on the card.
  const watch = (n) => c.page(n).evaluate(([fxSel, artSel, holes]) => new Promise((done, fail) => {
    let fxAt = null
    const stop = setTimeout(() => fail(new Error(`no kill scene (fx at ${fxAt})`)), 30000)
    const tick = setInterval(() => {
      const f = document.querySelector(fxSel)
      if (f && fxAt === null) {
        if (f.querySelectorAll('.playback-fx__hole').length !== holes) return fail(new Error(`fx with ${f.querySelectorAll('.playback-fx__hole').length} holes, not ${holes}`))
        fxAt = performance.now()
      }
      const stamp = document.querySelector(`${artSel} .action-announcer__stamp`)
      if (fxAt !== null && stamp && Number(getComputedStyle(stamp).opacity) > 0.95) {
        clearInterval(tick); clearTimeout(stop)
        done({ stampAfterMs: Math.round(performance.now() - fxAt), fxStill: !!document.querySelector(fxSel), text: f?.textContent ?? document.querySelector(fxSel)?.textContent ?? '' })
      }
    }, 20)
  }), [fx, art, Math.min(amount, 5)])
  const watched = Promise.all(c.names.map(watch))
  const sceneAt = film.page.waitForSelector(fx, { timeout: 30000 }).then(async () => ({ at: film.ms() / 1000, rect: await film.page.locator(art).boundingBox() }))
  await c.engine.raw(dealDamage(enemyId, amount))
  const seen = await watched
  const bad = c.names.filter((n, k) => seen[k].stampAfterMs < 800 || !seen[k].fxStill || !seen[k].text.includes(String(amount)))
  if (bad.length) throw new Error(`the stamp did not follow the killing shot in ${bad}: ${JSON.stringify(seen)}`)
  const { at, rect } = await sceneAt
  await film.page.waitForSelector('.action-announcer--scene', { state: 'detached', timeout: 30000 })
  await c.sleep(400)
  const raw = await film.stop(`${label}-full`)
  const pad = 60
  const zoomRect = rect && { x: rect.x - pad, y: rect.y - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
  // From the damage row's 재생 모달 before the scene to the scene's end.
  const from = Math.max(0, at - 1.6)
  const videos = [cut(raw, from + 0.5, null, `${c.outDir}/${label}.webm`, 1, 4.6), cut(raw, at, zoomRect, `${c.outDir}/${label}-zoom.webm`, 2, 3.2)]
  return [`stamp after the shot by ${seen.map((s) => s.stampAfterMs).join('/')} ms`, ...videos.filter(Boolean)]
}

export const steps = [
  {
    name: "Roland investigates the Study (forced +1) → every window plays the clue found, caused by the investigation, with rings",
    shot: 'clue',
    run: async (c) => {
      await c.decides('roland')
      await record(c)
      const p = c.page('roland')
      await investigate(c, 'roland')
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
    name: 'A Ghoul Priest engaged with Daisy is shot for 1, then 2 → every window draws the gunshot on its thumb, one hole per damage',
    run: async (c) => {
      await placed(c, 'daisy', PRIEST_ENGAGED, '01116', ['.enemy--playing-threat, .engaged-enemy-thumb--playing-threat'], 'priest-engaged', '')
      const priest = await c.until('the engaged Ghoul Priest', async () => (await enemyByCard(c, PRIEST_ENGAGED)) ?? 'not yet')
      await c.page('daisy').waitForSelector(thumb(priest.id))
      const shots = [
        ...await gunshot(c, 'thumb', priest.id, 1, 'gunshot-thumb-1'),
        ...await gunshot(c, 'thumb', priest.id, 2, 'gunshot-thumb-2'),
      ]
      return `shots ${shots.join(' ')}`
    },
  },
  {
    name: 'A Ghoul Priest on the map (not engaged) is shot for 1, then 2 → every window draws the gunshot on its card',
    run: async (c) => {
      await placed(c, 'wendy', PRIEST_ON_MAP, '01116', ['.enemy--playing-threat, .engaged-enemy-thumb--playing-threat'], 'priest-map', '')
      const priest = await c.until('the second Ghoul Priest', async () => (await enemyByCard(c, PRIEST_ON_MAP)) ?? 'not yet')
      await c.engine.raw({ tag: 'EngageMessage', contents: { tag: 'DisengageEnemy_', contents: ['c01005', priest.id] } })
      await c.page('daisy').waitForSelector(enemyBox('map', priest.id), { timeout: 30000 })
      const shots = [
        ...await gunshot(c, 'map', priest.id, 1, 'gunshot-map-1'),
        ...await gunshot(c, 'map', priest.id, 2, 'gunshot-map-2'),
      ]
      return `shots ${shots.join(' ')}`
    },
  },
  {
    name: 'The Swarm of Rats engaged with Daisy is shot dead for 2 → every window plays the killing shot on the defeat scene card, then the stamp',
    run: async (c) => {
      const rats = await c.until('the Swarm of Rats', async () => (await enemyByCard(c, SWARM_OF_RATS)) ?? 'not yet')
      return (await killingShot(c, rats.id, 2, 'kill-scene')).join(' ')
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
