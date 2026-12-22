// The map opens with its places in the middle of the view, whatever stands beside them on the
// stage (the music player's room at its right pushed them 60-200px left), and on a phone a
// one-place map is drawn larger than the 0.5 start zoom. A reload gives the same place and zoom,
// and nothing is saved until the player zooms by hand.
export const fixture = 'gathering-3p.json'
export async function setup() {}

const read = (p) => p.evaluate(() => {
  const s = document.querySelector('.location-cards-scroller').getBoundingClientRect()
  const g = document.querySelector('.location-cards').getBoundingClientRect()
  return {
    off: [g.left + g.width / 2 - s.left - s.width / 2, g.top + g.height / 2 - s.top - s.height / 2].map(Math.round),
    zoom: document.querySelector('.location-cards').style.transform,
    fits: g.left >= s.left && g.right <= s.right,
    saved: Object.keys(localStorage).filter((k) => k.includes('locationsZoom')),
  }
})

export const steps = [
  {
    name: 'the one place stands in the middle, as large as fits, and a reload draws it the same',
    run: async (c) => {
      const p = c.page('roland')
      await p.waitForSelector('.location-cards .location-cell')
      await c.sleep(1500)
      const first = await read(p)
      if (first.off.some((v) => Math.abs(v) > 6)) throw new Error(`off centre: ${JSON.stringify(first)}`)
      if (!first.fits || parseFloat(first.zoom.slice(6)) < 0.7) throw new Error(`not fitted: ${JSON.stringify(first)}`)
      if (first.saved.length) throw new Error(`a zoom nobody chose was saved: ${first.saved}`)
      await p.reload()
      await p.waitForSelector('.location-cards .location-cell')
      await c.sleep(1500)
      const again = await read(p)
      if (JSON.stringify(again) !== JSON.stringify(first)) throw new Error(`a reload differs: ${JSON.stringify({ first, again })}`)
      return JSON.stringify(first)
    },
  },
]
