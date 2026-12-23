// The browser half: one context per seat, a screen reader that turns each
// seat's window into plain data, and a recorder that samples it in the page.
import { DEVICES } from './devices.mjs'
import { chromium } from 'playwright'

// Every focus screen stands on FocusStage (`.fs`, teleported to body); the
// second class says which one. A minimised stage is a pill instead.
const SURFACE_CLASSES = {
  'skill-test-focus-wrapper': 'skillTest',
  'damage-soak-backdrop': 'damageAssignment',
  'gc-backdrop': 'genericChoice',
  'crf-backdrop': 'cardReveal',
  'aas-backdrop': 'agendaAct',
  'action-picker-backdrop': 'actionPicker',
  // The target prompt's list in front (TargetPromptBar), on the 전체 선택 화면.
  'target-prompt-stage': 'targetPrompt',
  // Only forced abilities in the question (TriggerFocusModal).
  'forced-trigger-stage': 'forcedTriggers',
  // A timing window's triggers, in the centre (TriggerFocusModal).
  'trigger-window-stage': 'triggers',
  // The 선택 창 (ChoiceModal), on the 전체 선택 화면.
  'choice-modal-stage': 'choiceWindow',
}

// Runs in the page. Kept dependency-free: it is serialised into each window.
function readScreen(surfaceClasses) {
  const visible = (el) => {
    if (!el) return false
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05
  }
  const surfaces = [...document.querySelectorAll('.fs')].filter(visible).map((el) => {
    const kind = Object.entries(surfaceClasses).find(([c]) => el.classList.contains(c))?.[1] ?? [...el.classList].join('.')
    return { kind, label: el.getAttribute('aria-label') ?? '' }
  })
  // The target prompt is a bar, not a stage, but it is a focus screen too.
  for (const el of document.querySelectorAll('.target-prompt-bar')) {
    if (visible(el)) surfaces.push({ kind: 'targetPrompt', label: el.getAttribute('aria-label') ?? '' })
  }
  // A drawn card's spotlight holds the window until its 확인.
  for (const el of document.querySelectorAll('.spotlight')) {
    if (visible(el)) surfaces.push({ kind: 'drawSpotlight', label: el.querySelector('.spotlight__title')?.textContent?.trim() ?? '' })
  }
  // So is the reaction dock while it offers an action window's triggers.
  for (const el of document.querySelectorAll('.reaction-stack-panel')) {
    if (visible(el) && el.querySelector('.stack-header')) surfaces.push({ kind: 'triggers', label: el.querySelector('.stack-header__title')?.textContent?.trim() ?? '' })
  }
  const pills = [...document.querySelectorAll('.minimized-pill, .mp')].filter(visible).length
  const ti = document.querySelector('.turn-indicator')
  const portrait = ti?.querySelector('.turn-indicator__portrait')?.getAttribute('src') ?? ''
  const code = portrait.match(/(\d{5})/)?.[1] ?? null
  return {
    surfaces,
    pills,
    turn: ti
      ? {
          code,
          mine: ti.classList.contains('turn-indicator--mine'),
          waiting: ti.classList.contains('turn-indicator--waiting'),
          text: (ti.querySelector('.turn-indicator__head')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        }
      : null,
    busyTabs: [...document.querySelectorAll('.tabs__header li')]
      .filter((li) => li.querySelector('.tab-busy'))
      .map((li) => li.getAttribute('data-player-id')),
    attacking: document.querySelectorAll('.engaged-enemy-thumb--attacking').length,
    // A skill test's stamp, once the result is in.
    testResult: document.querySelector('.st-result-stamp--success') ? 'success' : document.querySelector('.st-result-stamp--failure') ? 'failure' : null,
    // Log playback (the big centre card); the next question waits behind it.
    playback: [...document.querySelectorAll('.action-announcer')].some(visible),
    revealContinue: [...document.querySelectorAll('.crf-continue-btn')].filter(visible).length,
  }
}

// Runs in the page. What a reload must give back (AGENTS.md: the same backend
// state gives the same screen for that seat): the screen reader's surfaces,
// turn and busy tabs, plus what the seat can click, the board's text and the
// log tail. Transient by rule and left out: playback (read only to wait it out)
// and peer hover (`.peer-focus`, outside the regions read here).
function readView({ surfaceClasses, readScreenSrc }) {
  const screen = new Function(`return (${readScreenSrc})`)()(surfaceClasses)
  const text = (el) => (el?.innerText ?? '').replace(/\s+/g, ' ').trim()
  const visible = (el) => el.getBoundingClientRect().width > 0
  const body = document.querySelector('.scenario-body')
  return {
    playback: screen.playback,
    surfaces: screen.surfaces,
    pills: screen.pills,
    turn: screen.turn,
    busyTabs: screen.busyTabs,
    attacking: screen.attacking,
    testResult: screen.testResult,
    // The question as offered: every clickable the harness hook marks, and the
    // buttons on each focus screen, named by the screen's kind.
    offered: [...document.querySelectorAll('[class*="can-interact"]')].filter(visible)
      .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].filter((c) => !c.includes('hover')).sort().join('.')} ${el.getAttribute('data-id') ?? el.getAttribute('data-dock-category') ?? ''} "${text(el).slice(0, 40)}"`).sort(),
    focusButtons: [...document.querySelectorAll('.fs, .target-prompt-bar, .reaction-stack-panel, .spotlight')].filter(visible).flatMap((box) => {
      const kind = Object.entries(surfaceClasses).find(([c]) => box.classList.contains(c))?.[1] ?? box.classList[0]
      return [...box.querySelectorAll('button')].filter(visible)
        .map((el) => `${kind}: ${[...el.classList].sort().join('.')}${el.disabled ? ':disabled' : ''} "${text(el).slice(0, 40)}"`)
    }),
    board: {
      hud: text(document.querySelector('.left-hud-column')),
      top: text(body?.querySelector('.scenario-top-region')),
      locations: text(body?.querySelector('.location-cards-container')),
      player: [...(body?.children ?? [])].filter((c) => !c.matches('.focus-pill-stack, .scenario-top-region, .location-cards-container')).map(text).join(' | '),
      phases: text(document.querySelector('.phase-reaction-dock .phases')),
    },
    log: [...document.querySelectorAll('.game-log__list > li')].slice(-8).map(text),
  }
}

// Runs in the page. What a finger can't reach: the page scrolling sideways, a focus
// screen's button off the screen with nothing to scroll it in, or under another
// element; and (warnings) targets under 24 CSS px (WCAG 2.5.8) or covered on the board.
// A board target off the screen is not counted: the map pans and the hand swipes.
function readLayout({ touch }) {
  const W = innerWidth
  const H = innerHeight
  const name = (el) => `${el.tagName.toLowerCase()}.${[...el.classList].filter((c) => !c.includes('hover')).slice(0, 3).join('.')} "${(el.innerText ?? el.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim().slice(0, 30)}"`
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05
  }
  const clipX = (el) => ['hidden', 'auto', 'scroll', 'clip'].includes(getComputedStyle(el).overflowX)
  const scroller = (el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a)
      if ((/(auto|scroll)/.test(s.overflowY) && a.scrollHeight > a.clientHeight) || (/(auto|scroll)/.test(s.overflowX) && a.scrollWidth > a.clientWidth)) return true
    }
    return false
  }
  // Fully under something else: every point of a 5×5 grid over it hits another element
  // (a strip left showing is enough for a finger).
  const GRID = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((x) => [0.5, 0.1, 0.3, 0.7, 0.9].map((y) => [x, y]))
  const covered = (el) => {
    const r = el.getBoundingClientRect()
    const pts = GRID.map(([x, y]) => [r.left + r.width * x, r.top + r.height * y]).filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H)
    if (!pts.length) return null
    const hits = pts.map(([x, y]) => document.elementFromPoint(x, y))
    return hits.every((h) => h && !el.contains(h) && !h.contains(el)) ? hits[0] : null
  }
  // Hidden below the fold is fine if a scroll brings it out (a finger scrolls, and
  // Playwright's tap scrolls too): scroll it into view, look, and put every scroll back.
  const scrollsClear = (el) => {
    const saved = []
    for (let a = el.parentElement; a; a = a.parentElement) saved.push([a, a.scrollTop, a.scrollLeft])
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const clear = !covered(el)
    for (const [a, top, left] of saved) { a.scrollTop = top; a.scrollLeft = left }
    return clear
  }
  const fail = []
  const warn = []
  const doc = document.scrollingElement ?? document.documentElement
  if (doc.scrollWidth > W + 1) {
    // The outermost elements past the right edge with nothing clipping them.
    const out = [...document.body.querySelectorAll('*')].filter((el) => {
      if (el.getBoundingClientRect().right <= W + 1 || !shown(el)) return false
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (clipX(a)) return false
      return true
    })
    const top = out.filter((el) => !out.includes(el.parentElement)).slice(0, 3)
    fail.push(`the page scrolls sideways (${doc.scrollWidth}px in ${W}px): ${top.map((el) => `${name(el)} to ${Math.round(el.getBoundingClientRect().right)}px`).join(', ')}`)
  }
  // The board is as tall as what is seen, on every layout: what scrolls is a region inside it.
  if (doc.scrollHeight > H + 1) fail.push(`the page scrolls down (${doc.scrollHeight}px in ${H}px)`)
  const playback = [...document.querySelectorAll('.action-announcer')].some(shown)
  const focus = [...document.querySelectorAll('.fs, .target-prompt-bar, .reaction-stack-panel, .spotlight')].filter(shown)
  for (const el of focus.flatMap((box) => [...box.querySelectorAll('button')]).filter(shown)) {
    const r = el.getBoundingClientRect()
    if ((r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H || r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) && !scroller(el)) {
      fail.push(`${name(el)} is off the screen (${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}) with nothing to scroll it in`)
    } else if (!playback && !el.disabled) {
      const over = covered(el) && !scrollsClear(el) && covered(el)
      // A card view (CardSheet) opened over a screen covers it on purpose, closed with its own 닫기.
      if (over && !over.closest('[data-card-sheet]')) fail.push(`${name(el)} is under ${name(over)}, and scrolling does not bring it out`)
    }
    if (touch && Math.min(r.width, r.height) < 24) warn.push(`small target ${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`)
  }
  if (!playback && !focus.length) {
    for (const el of [...document.querySelectorAll('[class*="can-interact"]')].filter(shown)) {
      const r = el.getBoundingClientRect()
      if (r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) continue
      const over = covered(el)
      if (over) warn.push(`board target ${name(el)} is under ${name(over)}`)
      if (touch && Math.min(r.width, r.height) < 24) warn.push(`small target ${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`)
    }
  }
  return { fail, warn }
}

// One line per screen state, for the recorder's "went back" check.
export async function openTable({ base, gameId, seats, headed = false, onError, device = 'desktop' }) {
  const browser = await chromium.launch({ headless: !headed })
  const table = {}
  for (const s of seats) {
    const ctx = await browser.newContext({ ...DEVICES[device], locale: 'ko-KR' })
    await ctx.addCookies([{ name: 'arkham-token', value: s.token, url: base }])
    await ctx.addInitScript(() => localStorage.setItem('language', 'ko'))
    // VUE_PERF=1: src/devRenderProfile.ts tallies renders per step (run.mjs writes perf-<n>.json).
    if (process.env.VUE_PERF) await ctx.addInitScript(() => localStorage.setItem('vuePerf', '1'))
    // The narration voice is a GPU box on the LAN: answered empty here so a run doesn't hang on
    // its state. A scenario that checks what is read routes /tts on its page, which wins.
    await ctx.route('**/tts', (r) => r.fulfill({ status: 200, body: '' }))
    // No scenario hears the music: without YouTube's API the player never loads, so a run
    // neither waits on YouTube's network nor fails on its embed's console errors.
    await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }))
    const page = await ctx.newPage()
    // CPU_THROTTLE=<n>: each window's main thread n times slower, as on a busy machine.
    if (process.env.CPU_THROTTLE) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU_THROTTLE) })
    page.on('console', (m) => m.type() === 'error' && onError?.(s.name, `console.error: ${m.text()}`))
    page.on('pageerror', (e) => onError?.(s.name, `pageerror: ${e.message}`))
    // A failed load's console error names no URL: this line does (not the loads a reload cancels).
    page.on('requestfailed', (r) => r.url().startsWith(base) && r.failure()?.errorText !== 'net::ERR_ABORTED' && onError?.(s.name, `request failed: ${r.failure()?.errorText} ${r.url()}`))
    // The recorder: every 200 ms (the reviewers' logger pace) note the screen
    // when it changed. Read back with `trace()`.
    await page.addInitScript(
      ({ readScreenSrc, surfaceClasses }) => {
        const read = new Function(`return (${readScreenSrc})`)()
        window.__e2eTrace = []
        let last = ''
        setInterval(() => {
          if (!document.querySelector('.game-main')) return
          const s = read(surfaceClasses)
          const sig = JSON.stringify(s)
          if (sig !== last) {
            last = sig
            window.__e2eTrace.push({ t: Date.now(), s })
          }
        }, 200)
      },
      { readScreenSrc: readScreen.toString(), surfaceClasses: SURFACE_CLASSES },
    )
    await page.goto(`${base}/#/games/${gameId}`)
    table[s.name] = { ...s, page, ctx }
  }
  try {
    for (const seat of Object.values(table)) await seat.page.waitForSelector('.game-main', { timeout: 60000 })
  } catch (e) {
    await browser.close() // `run.mjs all` goes on to the next scenario
    throw e
  }
  // A reload starts a new recorder in the page; the samples before it are kept
  // here, one segment per page load.
  const segments = Object.fromEntries(Object.keys(table).map((n) => [n, []]))
  const current = (name) => table[name].page.evaluate(() => window.__e2eTrace)
  return {
    browser,
    seats: table,
    read: (name) => table[name].page.evaluate(readScreen, SURFACE_CLASSES),
    view: (name) => table[name].page.evaluate(readView, { surfaceClasses: SURFACE_CLASSES, readScreenSrc: readScreen.toString() }),
    // Modals that are not focus screens, so not in `surfaces`, but on the screen all the same (the
    // UI catalog groups shots by them): upstream's draggable windows (ChoiceModal, card windows)
    // and a card's view (CardSheet: a tap on a phone).
    modals: (name) => table[name].page.evaluate(() => [...document.querySelectorAll('.draggable, [data-card-sheet]')]
      .filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden')
      .map((el) => el.matches('[data-card-sheet]')
        ? { kind: 'cardSheet', label: el.getAttribute('aria-label') ?? '' }
        : { kind: 'draggable', label: (el.querySelector('.header-title')?.textContent ?? '').replace(/\s+/g, ' ').trim() })),
    layout: (name) => table[name].page.evaluate(readLayout, { touch: Boolean(DEVICES[device].hasTouch) }),
    async reload(name) {
      segments[name].push(await current(name))
      await table[name].page.reload()
      await table[name].page.waitForSelector('.game-main', { timeout: 60000 })
    },
    segments: async (name) => [...segments[name], await current(name)],
    trace: async (name, since = 0) => [...segments[name].flat(), ...(await current(name))].filter((e) => e.t >= since),
    close: () => browser.close(),
  }
}
