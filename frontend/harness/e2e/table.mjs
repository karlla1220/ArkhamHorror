// The browser half: one context per seat, a screen reader that turns each
// seat's window into plain data, and a recorder that samples it in the page.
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
  // So is the reaction stack while it offers triggers.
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

// One line per screen state, for the recorder's "went back" check.
export async function openTable({ base, gameId, seats, headed = false, onError }) {
  const browser = await chromium.launch({ headless: !headed })
  const table = {}
  for (const s of seats) {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, locale: 'ko-KR' })
    await ctx.addCookies([{ name: 'arkham-token', value: s.token, url: base }])
    await ctx.addInitScript(() => localStorage.setItem('language', 'ko'))
    const page = await ctx.newPage()
    // CPU_THROTTLE=<n>: each window's main thread n times slower, as on a busy machine.
    if (process.env.CPU_THROTTLE) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU_THROTTLE) })
    page.on('console', (m) => m.type() === 'error' && onError?.(s.name, `console.error: ${m.text()}`))
    page.on('pageerror', (e) => onError?.(s.name, `pageerror: ${e.message}`))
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
  for (const seat of Object.values(table)) await seat.page.waitForSelector('.game-main', { timeout: 30000 })
  return {
    browser,
    seats: table,
    read: (name) => table[name].page.evaluate(readScreen, SURFACE_CLASSES),
    trace: (name, since = 0) => table[name].page.evaluate((t) => window.__e2eTrace.filter((e) => e.t >= t), since),
    close: () => browser.close(),
  }
}
