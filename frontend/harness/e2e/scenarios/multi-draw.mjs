// A draw of several cards at once (round 47 D): Roland plays Preposterous Sketches
// (draw 3). The engine sends the draw (GameDrewCards) the moment it happens and the
// rows in the update after; the draw spotlight must come after the last row that
// names a drawn card and before Roland's next question.
// The second play draws Paranoia among the three: its reveal and the spotlight of the
// other two both show, each after the rows that name its cards.
// Roland's window has the draw spotlight on for every draw (default: upkeep only).
// `FILM=1` films Roland's window (multi-draw.webm).
import { id, surface, answerCard } from '../steps.mjs'

/* Like steps.mjs recordShown, but one entry per row as it comes up (rows with the same
 * sentence, three "카드 1장 뽑음", stay three), with the card art it shows. */
async function recordShown(c) {
  for (const n of c.names)
    await c.page(n).evaluate(() => {
      const seen = (window.__shown = [])
      let lastEl = null
      let lastFocus = null
      const t0 = performance.now()
      const tick = () => {
        // A new 재생 모달 element is a new row (v-if per row), even with the same sentence.
        const row = document.querySelector('.action-announcer')
        if (row && row !== lastEl) {
          const art = [...row.querySelectorAll('img')].map((i) => (i.getAttribute('src') ?? '').match(/(\d{5})/)?.[1]).filter(Boolean).join(',')
          seen.push(`${(row.querySelector('.action-announcer__sentence, .fs-title')?.textContent ?? '').trim()} [${art}]`)
        }
        lastEl = row
        const focus = document.querySelector('.spotlight')
          ? `spotlight`
          : document.querySelector('.crf-backdrop') ? 'reveal' : null
        if (focus && focus !== lastFocus) seen.push(focus)
        lastFocus = focus
        requestAnimationFrame(tick)
      }
      tick()
    })
}
const shown = (c, seat) => c.page(seat).evaluate(() => window.__shown ?? [])

export const fixture = 'gathering-3p.json'

const SKETCHES = [id(961), id(962)]
const FIRST = [[id(963), '01021'], [id(964), '01020'], [id(965), '01017']] // Guard Dog, Machete, Physical Training
const SECOND = [[id(966), '01086'], [id(967), '01097'], [id(968), '01088']] // Knife, Paranoia, Emergency Cache
const deckTop = (cardId, iid) => ({
  tag: 'DebugMoveCard',
  contents: [cardId, { tag: 'DebugCardDeck', contents: [{ tag: 'InvestigatorDeck', contents: iid }, 'DebugDeckTop'] }],
})

export async function setup({ engine, debug }) {
  const msgs = []
  for (const s of SKETCHES) msgs.push(debug.createCard(s, '02186'), debug.toHand(s, 'c01001'))
  // Second batch first: the first batch goes on top of it. Last pushed is drawn first.
  for (const [cid, code] of [...SECOND].reverse()) msgs.push(debug.createCard(cid, code), deckTop(cid, 'c01001'))
  for (const [cid, code] of [...FIRST].reverse()) msgs.push(debug.createCard(cid, code), deckTop(cid, 'c01001'))
  msgs.push(debug.investigatorTokens('c01001', 'Resource', 5))
  for (const m of msgs) await engine.raw(m)
}

const sketches = (p) => p.locator('img.card--can-interact.in-hand[src*="02186"]').first()

/* Where the spotlight came among the rows: after every row that says a card was
 * drawn (뽑음), and nothing logged after it played before it. */
function placed(seen, n) {
  const at = seen.indexOf('spotlight')
  if (at < 0) throw new Error(`${n}: no spotlight: ${JSON.stringify(seen)}`)
  const lastDraw = seen.findLastIndex((x) => x.includes('뽑음'))
  if (lastDraw > at) throw new Error(`${n}: a draw row played after the spotlight: ${JSON.stringify(seen)}`)
  return at
}

let film = null
// The button of what is open, once it is still (a closing one is skipped: the next poll sees what is left).
const closeOpen = (p, sel) => p.locator(sel).first().click({ timeout: 1500 }).catch(() => {})

export const steps = [
  {
    name: 'Roland plays Preposterous Sketches → draws three; the spotlight comes after the draw rows, before his turn',
    shot: 'spotlight',
    run: async (c) => {
      await c.decides('roland')
      // The spotlight by default shows upkeep draws only (settings.ts): this seat asks for every draw.
      const every = async (p) => {
        await p.evaluate(() => localStorage.setItem('arkhamDrawSpotlight', 'every'))
        await p.reload()
        await p.waitForSelector('.game-main', { timeout: 60000 })
      }
      await every(c.page('roland'))
      if (process.env.FILM) { film = await c.window('roland', { video: true }); await every(film.page) }
      await c.decides('roland')
      await c.sleep(1500)
      await recordShown(c)
      await answerCard(c, 'roland', sketches)
      await c.until("Roland's draw spotlight", async () => !!surface(await c.read('roland'), 'drawSpotlight'), 30000)
      const seen = await shown(c, 'roland')
      placed(seen, 'roland')
      const label = surface(await c.read('roland'), 'drawSpotlight').label
      const count = await c.page('roland').locator('.spotlight img, .spotlight .spotlight__card').count()
      return `roland: ${JSON.stringify(seen)}; spotlight "${label}", ${count} card elements`
    },
  },
  {
    name: "Roland closes it → his turn; the other windows never showed Roland's spotlight",
    run: async (c) => {
      await c.page('roland').click('.spotlight .spotlight__ok')
      await c.page('roland').mouse.move(2, 898)
      await c.decides('roland')
      await c.sleep(1500)
      const notes = []
      for (const n of c.names) notes.push(`${n}: ${JSON.stringify(await shown(c, n))}`)
      if (c.names.filter((n) => n !== 'roland').length) {
        for (const n of ['daisy', 'wendy']) if ((await shown(c, n)).includes('spotlight')) notes.push(`${n} showed a spotlight`)
      }
      await c.reloadSame('roland')
      return notes.join('<br>')
    },
  },
  {
    name: 'Roland plays the second → Knife, Paranoia, Emergency Cache: the reveal and the spotlight, each after its rows',
    shot: 'second',
    run: async (c) => {
      await recordShown(c)
      await answerCard(c, 'roland', sketches)
      const notes = []
      // Whichever opens first, each closes with its own button; record until both have been.
      await c.until('the reveal and the spotlight in Roland\'s window', async () => {
        const s = await c.read('roland')
        if (surface(s, 'cardReveal')) await closeOpen(c.page('roland'), '.crf-backdrop .crf-continue-btn')
        else if (surface(s, 'drawSpotlight')) await closeOpen(c.page('roland'), '.spotlight .spotlight__ok')
        const seen = await shown(c, 'roland')
        return (seen.includes('reveal') && seen.includes('spotlight')) || JSON.stringify(seen)
      }, 40000)
      await c.until("Roland's window clear", async () => {
        const s = await c.read('roland')
        if (surface(s, 'cardReveal')) await closeOpen(c.page('roland'), '.crf-backdrop .crf-continue-btn')
        else if (surface(s, 'drawSpotlight')) await closeOpen(c.page('roland'), '.spotlight .spotlight__ok')
        else return true
        return 'closing'
      })
      await c.page('roland').mouse.move(2, 898)
      for (const n of ['daisy', 'wendy']) {
        await c.until(`${n}'s reveal`, async () => (await shown(c, n)).includes('reveal') || JSON.stringify(await shown(c, n)), 30000)
        if (surface(await c.read(n), 'cardReveal')) await c.page(n).click('.crf-backdrop .crf-continue-btn')
      }
      await c.decides('roland', 30000)
      await c.sleep(3000)
      for (const n of c.names) console.log('  ', n, JSON.stringify(await shown(c, n)), JSON.stringify((await c.read(n)).surfaces))
      await c.until("Roland's window clear again", async () => {
        const s = await c.read('roland')
        if (surface(s, 'cardReveal')) await closeOpen(c.page('roland'), '.crf-backdrop .crf-continue-btn')
        else if (surface(s, 'drawSpotlight')) await closeOpen(c.page('roland'), '.spotlight .spotlight__ok')
        else return true
        return 'closing'
      })
      for (const n of c.names) notes.push(`${n}: ${JSON.stringify(await shown(c, n))}`)
      const seen = await shown(c, 'roland')
      placed(seen, 'roland')
      const rev = seen.indexOf('reveal')
      const parDraw = seen.findIndex((x) => x.includes('편집증') && x.includes('뽑음'))
      if (parDraw > rev) notes.push(`NOTE: Paranoia's draw row played after its reveal (${parDraw} > ${rev})`)
      if (film) notes.push(await film.stop('multi-draw'))
      await c.reloadSame('roland')
      return notes.join('<br>')
    },
  },
]
