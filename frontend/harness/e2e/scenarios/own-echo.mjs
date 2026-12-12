// A row that only says back what a seat just clicked is left out of that seat's own
// playback (LOG_ECHOES): Roland takes the resource action; Daisy's and Wendy's windows
// play "Roland gains 1 resource", Roland's plays nothing and offers his next action at once.
// Then Roland plays Emergency Cache: the play is his click (left out of his window), the 3
// resources it gives are what the card did (played everywhere). Then Roland draws: a draw is news (the card), so his own window still plays it (the
// row is his alone to read: the others never play another seat's draw).
import { id, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const CACHE = id(951)
export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(CACHE, '01088'), debug.toHand(CACHE, 'c01001')]) await engine.raw(m)
}

// Every 재생 모달 a window shows from now on, by its sentence.
const RECORD = () => {
  window.__played = []
  clearInterval(window.__playedTimer)
  window.__playedTimer = setInterval(() => {
    const a = document.querySelector('.action-announcer')
    const s = a?.querySelector('.action-announcer__sentence')?.innerText.replace(/\s+/g, ' ').trim()
    if (s && window.__played.at(-1) !== s) window.__played.push(s)
  }, 25)
}
const played = (c, n) => c.page(n).evaluate(() => window.__played)

export const steps = [
  {
    name: "Roland: Resource → the others play his gain, his own window doesn't",
    run: async (c) => {
      await c.decides('roland')
      await Promise.all(c.names.map((n) => c.page(n).evaluate(RECORD)))
      await c.answer('roland', '[data-dock-category="resource"]')
      const others = await c.until('Daisy and Wendy to play the gain', async () => {
        const all = await Promise.all(['daisy', 'wendy'].map((n) => played(c, n)))
        return all.every((p) => p.some((s) => s.includes('자원'))) ? all : JSON.stringify(all)
      })
      // His next action is offered while the others still play the row.
      const daisyStillPlaying = await c.page('daisy').evaluate(() => !!document.querySelector('.action-announcer'))
      await c.page('roland').waitForSelector('[data-dock-category="resource"]', { timeout: 5000 })
      await c.sleep(2500)
      const own = await played(c, 'roland')
      if (own.length) throw new Error(`Roland's window played ${JSON.stringify(own)} for his own click`)
      return JSON.stringify({ others, daisyStillPlaying, own })
    },
  },
  {
    name: 'Roland plays Emergency Cache → everyone plays the 3 resources, only the others play the card being played',
    run: async (c) => {
      await c.decides('roland')
      await Promise.all(c.names.map((n) => c.page(n).evaluate(RECORD)))
      await answerCard(c, 'roland', (p) => p.locator('img.card--can-interact.in-hand[src*="01088"]').first())
      const all = await c.until('every window to play the gain, the others the play too', async () => {
        const all = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, await played(c, n)])))
        const gain = (n) => all[n].some((s) => s.includes('자원'))
        const play = (n) => all[n].some((s) => s.includes('플레이'))
        return gain('roland') && ['daisy', 'wendy'].every((n) => gain(n) && play(n)) ? all : JSON.stringify(all)
      }, 30000)
      await c.sleep(1500)
      const own = await played(c, 'roland')
      if (own.some((s) => s.includes('플레이'))) throw new Error(`Roland's window played his own card play: ${JSON.stringify(own)}`)
      return JSON.stringify(all)
    },
  },
  {
    name: 'Roland: Draw → his own window still plays the draw',
    run: async (c) => {
      await c.decides('roland')
      await Promise.all(c.names.map((n) => c.page(n).evaluate(RECORD)))
      await c.answer('roland', '[data-dock-category="draw"]')
      const own = await c.until("Roland's window to play the draw", async () => {
        const p = await played(c, 'roland')
        return p.some((s) => s.includes('뽑')) ? p : JSON.stringify(p)
      }, 30000)
      return JSON.stringify(own)
    },
  },
]
