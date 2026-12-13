// Reactions around a skill test, and a test screen that holds still through them.
// Roland controls Drawing Thin (when you initiate a skill test: exhaust it) and Dr. Milan
// Christopher (+1 intellect; after you successfully investigate: gain 1 resource). He
// investigates the Study: Drawing Thin is offered inside the test screen as the test
// starts, Milan's reaction after the success. The reaction boxes, the commit row and the
// verdict come and go in the body; the title, the verdict's slot and the buttons at the
// foot stay where they were in every window.
import { id, surface, tokens, everyWindow, expectEngine, agreeEverywhere, investigate, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const DRAWING_THIN = id(51)
const MILAN = id(52)
const MILAN_IN_HAND = id(53) // a second copy in hand: the in-play one must not read as committed

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(DRAWING_THIN, '05159'), debug.placeCard('c01001', DRAWING_THIN),
    debug.createCard(MILAN, '01033'), debug.placeCard('c01001', MILAN),
    debug.createCard(MILAN_IN_HAND, '01033'), debug.toHand(MILAN_IN_HAND, 'c01001'),
    debug.forceTokens(['Zero']), // 3 + 1 (Milan) vs shroud 2: a success by 2
  ]) await engine.raw(m)
}

// The parts of the test screen that must not move, as one window has them (left, top).
// Measured with the scroll added back: on a small phone the screen scrolls to show a
// card below the fold, which is a finger's scroll, not the layout moving.
const FIXED = ['.fs-title', '.st-verdict-slot', '.fs-actions']
const layoutOf = (c, seat) =>
  c.page(seat).evaluate((sels) => Object.fromEntries(sels.map((s) => {
    const el = document.querySelector(`.skill-test-focus-wrapper ${s}`)
    if (!el) return [s, null]
    const r = el.getBoundingClientRect()
    let [x, y] = [r.left, r.top]
    for (let a = el.parentElement; a; a = a.parentElement) [x, y] = [x + a.scrollLeft, y + a.scrollTop]
    return [s, [Math.round(x), Math.round(y)]]
  })), FIXED)

// The first layout each window showed; every later step compares against it.
let first = null
async function holdsStill(c, what) {
  const now = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, await layoutOf(c, n)])))
  if (!first) {
    first = now
    return `${what}: layout taken`
  }
  for (const n of c.names) {
    const moved = FIXED.filter((s) => now[n][s] && first[n][s] && JSON.stringify(now[n][s]) !== JSON.stringify(first[n][s]))
    if (moved.length) throw new Error(`${n}, ${what}: moved ${moved.map((s) => `${s} ${JSON.stringify(first[n][s])} → ${JSON.stringify(now[n][s])}`).join(', ')}`)
  }
  return `${what}: title, verdict slot and buttons unmoved in every window`
}

const reactionTile = (text) => (p) => p.locator('.skill-test-focus-wrapper .st-reaction-list .wide-tile', { hasText: text })

let resourcesBefore = 0

export const steps = [
  {
    name: 'Roland investigates the Study → Drawing Thin is offered inside the test screen, before the commit window',
    shot: 'drawing-thin',
    run: async (c) => {
      resourcesBefore = tokens((await c.engine.get()).investigators.c01001, 'Resource')
      await investigate(c, 'roland')
      await everyWindow(c, 'the intellect test', (s) => surface(s, 'skillTest'))
      await agreeEverywhere(c)
      await c.until("Drawing Thin in Roland's test screen", async () => (await reactionTile('아슬아슬한 줄타기')(c.page('roland')).count()) === 1)
      return holdsStill(c, 'Drawing Thin offered')
    },
  },
  {
    name: 'Roland skips it → the commit window; nothing fixed moves',
    shot: 'commit',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-skip-btn')
      await c.until("the draw button in Roland's window", async () => (await c.page('roland').locator('.skill-test-focus-wrapper .st-primary-btn').count()) === 1)
      return holdsStill(c, 'commit window')
    },
  },
  {
    name: "Milan's +1 is a round chip ahead of the cards, not a modifier chip; his copy in hand is a hand card",
    shot: 'sources',
    run: async (c) => {
      const p = c.page('roland')
      const mod = p.locator('.skill-test-focus-wrapper .st-source-mod:has(img[src*="01033"])')
      if ((await mod.count()) !== 1) throw new Error('no Milan source in the commit row')
      const value = (await mod.locator('.st-source-mod__value').innerText()).trim()
      if (value !== '+1') throw new Error(`Milan's source says ${value}`)
      const chips = await p.locator('.skill-test-focus-wrapper .st-modifiers-row').count()
      if (chips) throw new Error('a modifier chip row still shows')
      const inHand = p.locator('.skill-test-focus-wrapper .st-commit-slot:not(.st-commit-slot--in):has(img[src*="01033"])')
      if ((await inHand.count()) !== 1) throw new Error("Milan's copy in hand isn't offered as a hand card")
      return `source: Milan ${value}; his copy in hand offered apart`
    },
  },
  {
    name: 'Roland commits Deduction → it stands raised after the Milan chip; nothing fixed moves',
    shot: 'committed',
    run: async (c) => {
      const slot = (p) => p.locator('.skill-test-focus-wrapper .st-commit-slot:has(img[src*="01039"])')
      await answerCard(c, 'roland', (p) => slot(p).locator('.hybrid-card').first())
      await c.until('Deduction committed in Roland\'s window', async () => (await slot(c.page('roland')).first().getAttribute('class'))?.includes('st-commit-slot--in'))
      return holdsStill(c, 'Deduction committed')
    },
  },
  {
    name: 'Roland draws (0): while the reel turns the number goes 5 → 3 (printed intellect) → 4 (Milan fires +1) → 5 (Deduction fires +1); the landed token fires + 0; success; nothing fixed moves',
    shot: 'result',
    run: async (c) => {
      const p = c.page('roland')
      // Every value the skill number shows while it plays.
      await p.evaluate(() => {
        const seen = []
        window.__stNumbers = seen
        const read = () => {
          const t = document.querySelector('.skill-test-focus-wrapper .st-stat-number--skill')?.textContent?.trim()
          if (t && seen.at(-1) !== t) seen.push(t)
        }
        read()
        new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true })
        // Which sources charged, in order.
        const charged = []
        window.__stCharged = charged
        new MutationObserver((ms) => {
          for (const m of ms) {
            const el = m.target
            if (el.classList?.contains('st-duel-charge') && charged.at(-1) !== el.className) charged.push(el.className)
          }
        }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] })
      })
      // Frames of the beams in Roland's window, timed from Milan's charge: a source
      // charges 300ms, its stream leaves 120ms later and lands 400ms after that; the next
      // source starts 240ms behind it.
      // A MutationObserver in the page: a selector wait polls on animation frames and can
      // miss a 300ms class in a window that isn't in front.
      const charged = (sel) =>
        p
          .evaluate(
            (q) =>
              new Promise((res, rej) => {
                const hit = () => document.querySelector(q)
                if (hit()) return res()
                const mo = new MutationObserver(() => {
                  if (hit()) {
                    mo.disconnect()
                    res()
                  }
                })
                mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
                setTimeout(() => {
                  mo.disconnect()
                  rej(new Error('timeout'))
                }, 20000)
              }),
            `.skill-test-focus-wrapper ${sel}.st-duel-charge`,
          )
          .catch(async () => {
            throw new Error(`${sel} never charged; seen: ${JSON.stringify(await p.evaluate(() => window.__stCharged))}`)
          })
      const milanCharged = charged('.st-source-mod')
      const tokenCharged = milanCharged.then(() => charged('.st-disc'))
      tokenCharged.catch(() => {}) // awaited below; not an unhandled rejection meanwhile
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await milanCharged
      const t0 = Date.now()
      // The source row fires while the reel turns; the token fires once it has landed.
      if (!(await p.locator('.skill-test-focus-wrapper .st-disc--spinning').count())) throw new Error("Milan fired after the reel stopped")
      const at = async (ms) => {
        const left = t0 + ms - Date.now()
        if (left > 0) await p.waitForTimeout(left)
      }
      await at(560)
      await c.shot('beam-milan', ['roland'])
      await at(240 + 600)
      await c.shot('beam-deduction', ['roland'])
      await at(240 + 820 + 120)
      await c.shot('beam-ring', ['roland'])
      await tokenCharged
      if (await p.locator('.skill-test-focus-wrapper .st-disc--spinning').count()) throw new Error('the token fired before its reel stopped')
      await p.waitForTimeout(560)
      await c.shot('beam-token', ['roland'])
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      const seen = await p.evaluate(() => window.__stNumbers)
      if (seen.join(' ') !== '5 3 4 5') throw new Error(`the number showed ${seen.join(' → ')}`)
      return `number: ${seen.join(' → ')}; ${await holdsStill(c, 'success')}`
    },
  },
  {
    name: "Roland applies it → Milan's reaction is offered in the test screen, under the verdict; nothing fixed moves",
    shot: 'milan',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until("Milan's reaction in Roland's test screen", async () => (await reactionTile('밀란')(c.page('roland')).count()) === 1)
      return holdsStill(c, "Milan's reaction")
    },
  },
  {
    name: 'Roland takes it → 1 resource; the test screen steps aside',
    shot: 'after',
    run: async (c) => {
      await c.answer('roland', reactionTile('밀란'))
      await everyWindow(c, 'no test screen', (s) => !surface(s, 'skillTest'))
      const roland = (await c.engine.get()).investigators.c01001
      return expectEngine(c, "Roland's resources", tokens(roland, 'Resource'), resourcesBefore + 1)
    },
  },
]
