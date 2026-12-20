// The map follows the playback: a row whose place on the map lies out of the map's view
// (zoomed in, scrolled away) scrolls the map to it, so its 재생 모달 sits beside it. The
// page itself does not scroll. A map held in a drag
// stays where the hand holds it. `FILM=1` films the first (map-pan.webm).
import * as pb from './playback.mjs'
export const fixture = pb.fixture
export const setup = pb.setup
const state = (p) => p.evaluate(() => {
  const s = document.querySelector('.location-cards-scroller')
  const a = document.querySelector('.location-cards-container .playback-anchor')?.getBoundingClientRect()
  const m = document.querySelector('.action-announcer')?.getBoundingClientRect()
  const r = s.getBoundingClientRect()
  return { scroll: [Math.round(s.scrollLeft), Math.round(s.scrollTop)], panning: s.dataset.panning !== undefined, playing: !!m, page: [scrollX, scrollY], view: [r.left, r.top, r.right, r.bottom].map(Math.round),
    anchor: a && [a.left, a.top, a.right, a.bottom].map(Math.round), modal: m && [m.left, m.top, m.right, m.bottom].map(Math.round) }
})
// The slider where the map shows one; a phone has none, and a double tap zooms to 3 there.
const zoomIn = async (p) => {
  const slider = p.locator('.zoom-slider')
  if (await slider.isVisible()) return slider.fill('3.5')
  const box = await p.locator('.location-cards-scroller').boundingBox()
  await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
}
export const steps = [
  {
    name: "zoomed and scrolled away, a row about Roland pans Daisy's map to him",
    run: async (c) => {
      await c.decides('roland')
      // Another seat's window: Roland's own leaves out the gain he clicked (LOG_ECHOES).
      const film = await c.window('daisy', { video: !!process.env.FILM })
      const p = film.page
      await c.sleep(1500)
      await zoomIn(p)
      await c.sleep(500)
      await p.evaluate(() => { const s = document.querySelector('.location-cards-scroller'); s.scrollTo(s.scrollWidth, s.scrollHeight) })
      await c.sleep(1500)
      const before = await state(p)
      await p.screenshot({ path: `${c.outDir}/before.png` })
      await c.answer('roland', '[data-dock-category="resource"]')
      // Caught on the frame it shows: waitForSelector backs off to 500 ms polls, and the modal
      // is up for 1.3 s. It shows only once the map is there (revealPlaybackAnchor), so a
      // moment to lay out is all the wait it needs.
      await p.waitForFunction(() => !!document.querySelector('.action-announcer'), null, { polling: 'raf', timeout: 30000 })
      await c.sleep(300)
      const during = await state(p)
      await p.screenshot({ path: `${c.outDir}/during.png` })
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
  // The second window holds the map in a drag while the first takes the action.
  {
    name: 'a map held in a drag does not pan to the playing row',
    run: async (c) => {
      await c.decides('roland')
      const w = await c.window('daisy')
      const p = w.page
      await c.sleep(1500)
      await zoomIn(p)
      await c.sleep(500)
      await p.evaluate(() => { const s = document.querySelector('.location-cards-scroller'); s.scrollTo(s.scrollWidth, s.scrollHeight) })
      await c.sleep(1000)
      const r = await p.locator('.location-cards-scroller').boundingBox()
      await p.mouse.move(r.x + r.width - 60, r.y + r.height - 60)
      await p.mouse.down()
      await p.mouse.move(r.x + r.width - 70, r.y + r.height - 70, { steps: 3 })
      const before = await state(p)
      await c.answer('roland', '[data-dock-category="resource"]')
      const samples = []
      // 3 s at least; on a loaded machine the row can start later, so up to 9 s until it plays.
      for (let i = 0; i < 60 && (i < 20 || !samples.some((s) => s.playing)); i++) { samples.push(await state(p)); await c.sleep(150) }
      await p.screenshot({ path: `${c.outDir}/held.png` })
      await p.mouse.up()
      await c.sleep(1500)
      const after = await state(p)
      await w.stop()
      const moved = samples.filter((s) => s.scroll.join() !== before.scroll.join())
      const note = JSON.stringify({ before, playedWhileHeld: samples.some((s) => s.playing), moved: moved.length, last: samples.at(-1), after })
      if (!samples.some((s) => s.playing)) throw new Error(`no playback seen while held: ${note}`)
      if (moved.length) throw new Error(`the map moved under the drag: ${note}`)
      return note
    },
  },
]
