// The map follows the playback: a row whose place on the map lies out of the map's view
// (zoomed in, scrolled away) scrolls the map to it, so its 재생 모달 sits beside it. The
// page itself does not scroll. `FILM=1` films it (map-pan.webm).
import * as pb from './playback.mjs'
export const fixture = pb.fixture
export const setup = pb.setup
const state = (p) => p.evaluate(() => {
  const s = document.querySelector('.location-cards-scroller')
  const a = document.querySelector('.location-cards-container .playback-anchor')?.getBoundingClientRect()
  const m = document.querySelector('.action-announcer')?.getBoundingClientRect()
  const r = s.getBoundingClientRect()
  return { scroll: [Math.round(s.scrollLeft), Math.round(s.scrollTop)], page: [scrollX, scrollY], view: [r.left, r.top, r.right, r.bottom].map(Math.round),
    anchor: a && [a.left, a.top, a.right, a.bottom].map(Math.round), modal: m && [m.left, m.top, m.right, m.bottom].map(Math.round) }
})
export const steps = [
  {
    name: 'zoomed and scrolled away, a row about Roland pans the map to him',
    run: async (c) => {
      await c.decides('roland')
      const film = await c.window('roland', { video: !!process.env.FILM })
      const p = film.page
      await c.sleep(1500)
      await p.locator('.zoom-slider').fill('3.5')
      await c.sleep(500)
      await p.evaluate(() => { const s = document.querySelector('.location-cards-scroller'); s.scrollTo(s.scrollWidth, s.scrollHeight) })
      await c.sleep(1500)
      const before = await state(p)
      await c.answer('roland', '[data-dock-category="resource"]')
      await p.waitForSelector('.action-announcer', { timeout: 30000 })
      await c.sleep(1100)
      const during = await state(p)
      await c.sleep(2500)
      await p.screenshot({ path: `${c.outDir}/after.png` })
      const path = await film.stop('map-pan')
      if (!during.modal || !(during.modal[1] >= during.anchor[3] - 1 || during.modal[3] <= during.anchor[1] + 1)) throw new Error(`the 재생 모달 is not beside its place: ${JSON.stringify(during)}`)
      const inView = during.anchor && during.anchor[0] >= during.view[0] - 1 && during.anchor[2] <= during.view[2] + 1 && during.anchor[1] >= during.view[1] - 1 && during.anchor[3] <= during.view[3] + 1
      if (!inView) throw new Error(`anchor not in view: ${JSON.stringify({ before, during })}`)
      if (during.page.some(Boolean)) throw new Error(`the page scrolled: ${JSON.stringify(during)}`)
      return [JSON.stringify({ before, during }), path].filter(Boolean)
    },
  },
]
