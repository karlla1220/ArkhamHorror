// What the scenarios share: reading the screens, waiting on every window, and
// the moves more than one scenario makes.

// Fixed ids so a card made in setup is the same card on every run.
export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const surface = (screen, kind) => screen.surfaces.find((s) => s.kind === kind)
export const tokens = (entity, name) => entity.tokens.find(([k]) => k === name)?.[1] ?? 0
export const enemy = async (c, code) => Object.values((await c.engine.get()).enemies).find((e) => e.cardCode === `c${code}`)
export const thumb = (enemyId) => `.engaged-enemy-thumb[data-engaged-enemy-id="${enemyId}"]`

export async function everyWindow(c, what, test, timeout) {
  return c.until(`${what} in every window`, async () => {
    const all = await c.readAll()
    const bad = c.names.filter((n) => !test(all[n], n))
    return bad.length === 0 || `not in ${bad.join(', ')}: ${JSON.stringify(Object.fromEntries(bad.map((n) => [n, all[n]])))}`
  }, timeout)
}

// Every window names the same seat in the turn indicator and lights the same
// tabs, whoever that is (a commit window asks several seats at once).
export const agreeEverywhere = (c) =>
  c.until('every window to agree on the turn indicator and busy tabs', async () => {
    const all = await c.readAll()
    const sigs = c.names.map((n) => JSON.stringify([all[n].turn?.code, [...all[n].busyTabs].sort()]))
    return sigs.every((x) => x === sigs[0]) ? all : c.names.map((n, k) => `${n}: ${sigs[k]}`).join('; ')
  })

export const ringEverywhere = (c) => everyWindow(c, "the attacker's threat ring", (s) => s.attacking === 1)

export async function expectEngine(c, label, actual, expected) {
  if (actual !== expected) throw new Error(`engine: ${label} is ${actual}, expected ${expected}`)
  return `engine: ${label} ${actual}`
}

// Assign one point at a time in the damage modal, as the player clicks.
export async function soak(c, seat, picks) {
  for (const [who, kind] of picks) {
    await c.answer(seat, `.damage-soak-backdrop .recipient-card--${who} .assign-btn--${kind}`)
  }
}

// A revealed encounter card: every window shows it, and each closes its own with
// 계속. With `reload`, the drawer's window is reloaded on the reveal instead of
// pressing 계속 (see below).
export async function revealSeen(c, drawer, title, { reload = false } = {}) {
  for (const n of c.names) {
    await c.until(`${n}'s reveal of ${title} with 계속`, async () => {
      const s = await c.read(n)
      return (surface(s, 'cardReveal')?.label.includes(title) && s.revealContinue === 1) || JSON.stringify(s.surfaces)
    }, 30000)
  }
  // Round 47 A: a 계속 says a choice waits behind the reveal in exactly the windows of
  // the seats the engine waits on.
  const waiting = new Set((await c.engine.deciders()).map((iid) => c.names.find((n) => `c${c.code(n)}` === iid)))
  const cues = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, await c.page(n).locator('.crf-continue-btn--waiting').count()])))
  const wrong = c.names.filter((n) => (cues[n] === 1) !== waiting.has(n))
  if (wrong.length) throw new Error(`the 계속 cue is in ${JSON.stringify(cues)}, the engine waits on ${[...waiting]}`)
  const cueNote = `cue on ${c.names.filter((n) => cues[n]).join(',') || 'nobody'} (engine waits on ${[...waiting]})`
  for (const n of c.names.filter((n) => !(reload && n === drawer))) await c.press(c.page(n).locator('.crf-backdrop .crf-continue-btn').first())
  if (!reload) return cueNote
  // The reveal is the presentation of a GameCard event, not a question the
  // engine keeps (it already waits on the next seat), so a reload drops it like
  // playback; what it told must still be in the log tail.
  const after = await c.reloadSame(drawer, { transient: ['cardReveal'] })
  const tail = await logTail(c, drawer, after)
  if (!tail.some((l) => l.includes(title))) throw new Error(`after the reload, ${drawer}'s log tail does not name ${title}: ${JSON.stringify(tail)}`)
  if (surface(await c.read(drawer), 'cardReveal')) await c.press(c.page(drawer).locator('.crf-backdrop .crf-continue-btn').first())
  return `${cueNote}; the reveal is gone after ${drawer}'s reload (GameCard is an event, not state); the log tail names ${title}`
}

// An encounter draw from the mythos prompt: the drawer presses the back (or a deck tile), then the reveal.
export async function encounterDraw(c, drawer, title, opts) {
  // The back in the middle of the drawer's screen, before it is pressed (UI catalog).
  await c.page(drawer).locator('.encounter-draw-card').first().waitFor()
  await c.page(drawer).waitForTimeout(400) // the stage's fade-in
  await c.shot(`encounter-draw-${drawer}`, [drawer])
  await recordShown(c)
  await c.answer(drawer, '.encounter-draw-card, .target-prompt-bar .wide-tile, .target-prompt-stage .wide-tile')
  const note = await revealSeen(c, drawer, title, opts)
  if (opts?.reload) return note // the drawer's reload wipes what its window recorded
  // The drawer pressed: its reveal follows at once. The others are told who drew it first
  // (LOG_ECHOES, logPlayback.ts).
  for (const n of c.names) {
    const seen = await shown(c, n)
    const at = seen.indexOf('reveal')
    const drew = seen.slice(0, at < 0 ? seen.length : at).some((x) => x.includes('뽑음'))
    if (drew !== (n !== drawer)) throw new Error(`${n}: the draw row ${drew ? 'played' : 'did not play'} before the reveal: ${JSON.stringify(seen)}`)
  }
  return `${note}; the draw row before the reveal only for the others`
}

// The cards committed to the current skill test, as one window shows them
// (card codes from their images, sorted).
export const committed = (c, seat) =>
  c.page(seat).evaluate(() =>
    [...document.querySelectorAll('.skill-test-focus-wrapper .st-committed-box .card-row-card')]
      .map((el) => [...el.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '').join(' ').match(/(\d{5})/)?.[1] ?? '?')
      .sort(),
  )

export async function committedEverywhere(c, codes) {
  const want = [...codes].sort().join()
  return c.until(`committed cards ${want || 'none'} in every window`, async () => {
    const got = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, (await committed(c, n)).join()])))
    const bad = c.names.filter((n) => got[n] !== want)
    return bad.length === 0 || JSON.stringify(got)
  })
}

/* What a window showed, in order: each 재생 row's sentence as it comes up, and `spotlight`
 * or `reveal` when one opens. Started before the moves that bring them; read with shown(). */
export async function recordShown(c) {
  for (const n of c.names)
    await c.page(n).evaluate(() => {
      const seen = (window.__shown = [])
      let last = null
      const tick = () => {
        const row = document.querySelector('.action-announcer')
        const now = document.querySelector('.spotlight')
          ? 'spotlight'
          : document.querySelector('.crf-backdrop')
            ? 'reveal'
            : row ? (row.querySelector('.action-announcer__sentence, .fs-title')?.textContent ?? '').trim() : null
        if (now && now !== last) seen.push(now)
        last = now
        requestAnimationFrame(tick)
      }
      tick()
    })
}
export const shown = (c, seat) => c.page(seat).evaluate(() => window.__shown ?? [])

/* The question inside the test screen draws only what the screen itself does not: a card of the
 * commit row or a trigger of its box came twice once, the second under the fold. */
export async function drawnOnce(c) {
  for (const n of c.names) {
    const again = await c.page(n).locator('.skill-test-focus-wrapper .st-embedded-question :is(button, img)').count()
    if (again) throw new Error(`${n}: ${again} choices of the test drawn again under it`)
  }
}

// Investigate: the dock's button lights every location some investigate reaches; the lit
// location opens its ways to investigate it, and the tile picks one.
export async function investigate(c, seat, tile = null) {
  const p = c.page(seat)
  // No tile: the basic investigation, marked on its row (data-basic) whatever its words.
  const row = (q, sel) => (tile ? q.locator(sel, { hasText: tile }) : q.locator(`${sel}[data-basic]`)).first()
  if (c.touch) {
    // A phone has no dock buttons for it: tap the location, its target sheet opens with its
    // choices as rows (the same sheet a mouse gets). It waits for the place to offer something,
    // as the dock button does by being disabled: a tap before the action window only reads it.
    await p.locator('.location-cards-container .location--can-interact-cursor').first().waitFor({ timeout: 30000 })
    await c.press(p.locator('.location-cards-container .card-frame-inner').first())
  } else {
    await c.press(p.locator('[data-dock-category="investigate"]').first())
    await c.press(p.locator('.card-frame-inner.focus-target').first())
  }
  await c.answer(seat, (q) => row(q, '.action-picker-backdrop .wide-tile'))
}

// Fight an enemy: the dock's Fight then the enemy with a mouse; on a phone, tap the
// enemy and its action list opens. `tile` names the row to pick; none, the basic attack.
export async function fight(c, seat, enemyId, tile = null) {
  const p = c.page(seat)
  if (!c.touch) await c.press(p.locator('[data-dock-category="fight"]').first())
  // The dock button waits for the action window by being disabled until then; the
  // enemy says the same with its actionable mark.
  else await p.locator(`${thumb(enemyId)}.engaged-enemy-thumb--actionable`).first().waitFor({ timeout: 30000 })
  await c.press(p.locator(thumb(enemyId)).first())
  const rows = p.locator('.action-picker-backdrop .wide-tile')
  await c.press((tile ? rows.filter({ hasText: tile }) : p.locator('.action-picker-backdrop .wide-tile[data-basic]')).first())
}

// End the seat's turn. A phone shows the button in the row only once draw and resource
// are no longer offered; before that it is in the piles row of the portrait's sheet (the HUD's own).
export async function endTurn(c, seat) {
  const p = c.page(seat)
  const button = p.locator('.cmd-btn--end-turn').first()
  await button.waitFor({ state: 'attached', timeout: 30000 })
  const opened = c.touch && !(await button.isVisible())
  if (opened) await c.press(p.locator('.hud-phone-toggle').first())
  await c.answer(seat, () => (opened ? p.locator('.hud-end-turn').first() : button))
  if (opened && (await p.locator('.hud--phone-open').count())) await c.press(p.locator('.hud-phone-toggle').first())
}

// Answer the one choice a card offers (a commit, an uncommit): a mouse clicks the card;
// a finger taps it, which opens the card view, and presses the view's button.
export async function answerCard(c, seat, card) {
  if (!c.touch) return c.answer(seat, card)
  await bringToFanFocus(c.page(seat), card(c.page(seat)))
  await c.press(card(c.page(seat)))
  await c.answer(seat, (p) => p.locator('[data-card-sheet] .card-sheet__action').first())
}

// A hand card on a phone sits in the fan, mostly under its neighbours until it is in the
// middle: drag the fan sideways (as a finger would) until it is. Nothing for other cards.
export async function bringToFanFocus(page, card) {
  for (let i = 0; i < 12; i++) {
    const at = await card.evaluate((el) => {
      const fan = el.closest('.hand-fan')
      // The wide layout's hand (a tablet's too) shows every card where it stands: nothing to drag.
      if (!fan || innerWidth > 1100) return null
      const r = el.getBoundingClientRect()
      const f = fan.getBoundingClientRect()
      return { dx: f.x + f.width / 2 - (r.x + r.width / 2), y: f.y + f.height / 2, x: f.x + f.width / 2 }
    })
    if (!at || Math.abs(at.dx) < 20) return
    const step = Math.sign(at.dx) * 40
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await page.mouse.move(at.x + step / 2, at.y, { steps: 2 })
    await page.mouse.move(at.x + step, at.y, { steps: 2 })
    await page.mouse.up()
    await page.waitForTimeout(260)
  }
}

// The log tail as the seat can read it. A phone starts with the log panel closed (it would
// cover the board), so it is opened the way a player would, read, and closed again.
export async function logTail(c, seat, view = null) {
  const v = view ?? (await c.read(seat))
  if (v.log.length > 0) return v.log
  const p = c.page(seat)
  const toggle = p.locator('[aria-controls="game-log-sidebar"][aria-expanded="false"]').first()
  if ((await toggle.count()) === 0) return v.log
  await c.press(toggle)
  await p.waitForSelector('.game-log__list > li', { timeout: 10000 }).catch(() => {})
  const tail = await p.evaluate(() => [...document.querySelectorAll('.game-log__list > li')].slice(-8).map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
  await c.press(p.locator('[aria-controls="game-log-sidebar"][aria-expanded="true"]').first())
  return tail
}

// Upkeep's draws show as reveals or draw spotlights that wait for a press: close them as they come.
export function closeReveals(c) {
  let on = true
  const done = (async () => {
    while (on) {
      for (const n of c.names) await c.page(n).locator('.crf-backdrop .crf-continue-btn, .spotlight .spotlight__ok').first().click({ timeout: 200 }).catch(() => {})
      await c.sleep(200)
    }
  })()
  return async () => { on = false; await done }
}
