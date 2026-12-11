// A row that only says back what a seat just clicked is left out of that seat's own
// playback (LOG_ECHOES): Roland takes the resource action; Daisy's and Wendy's windows
// play "Roland gains 1 resource", Roland's plays nothing and offers his next action at once.
// Then Roland draws: a draw is news (the card), so his own window still plays it (the
// row is his alone to read: the others never play another seat's draw).
export const fixture = 'gathering-3p.json'
export async function setup() {}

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
