// Dev only (window.__sfxTrace). Hold one seat's ratchet until midway through
// the roll. Its late download must not replay earlier clicks or shift the
// landing, beam or verdict. Run with FAIL_DUEL=1 for the red beam and failure.
import { investigate } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const fail = process.env.FAIL_DUEL === '1'

export async function setup({ engine, debug }) {
  await engine.raw(debug.forceTokens([fail ? 'AutoFail' : 'Zero']))
}

function observe() {
  const marks = window.__marks = {}
  new MutationObserver(() => {
    const spinning = document.querySelector('.st-disc--spinning')
    if (spinning) marks.start ??= performance.now()
    if (marks.start && !spinning) marks.stop ??= performance.now()
    if (document.querySelector('.st-beam-head')) marks.beam ??= performance.now()
    if (document.querySelector('.st-duel > .verdict')) marks.verdict ??= performance.now()
    if (document.querySelector('.st-result-stamp')) marks.stamp ??= performance.now()
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
}

export const steps = [{
  name: 'Each seat sounds its own reel, beam and result, even with a late download',
  run: async (c) => {
    const slow = c.page('wendy')
    const gate = Promise.withResolvers()
    await slow.route('**/audio/sfx/reelTick*.m4a*', async (route) => {
      await gate.promise
      await route.continue()
    })
    try {
      await investigate(c, 'roland')
      const draw = '.skill-test-focus-wrapper .st-primary-btn'
      await c.until('draw', async () => await c.page('roland').locator(draw).count() === 1)
      for (const name of c.names) await c.page(name).evaluate(observe)
      await c.answer('roland', draw)
      await slow.waitForSelector('.st-disc--spinning')
      await c.sleep(1000)
    } finally {
      gate.resolve()
    }
    const report = []
    for (const name of c.names) {
      const page = c.page(name)
      await page.waitForSelector('.st-result-stamp', { timeout: 20000 })
      const { sounds, marks } = await page.evaluate(() => ({ sounds: window.__sfxTrace, marks: window.__marks }))
      const cues = [['reelStop', 'stop', 0], ['stream', 'beam', 0], fail ? ['fail', 'stamp', 120] : ['pass', 'verdict', 0]]
      for (const [file, key, delay] of cues) {
        const hits = sounds.filter(s => s.file === file)
        const skew = hits[0]?.at - marks[key] - delay
        if (hits.length !== 1 || !Number.isFinite(skew) || Math.abs(skew) > 80) throw Error(`${name} ${file} offset ${skew} ms`)
      }
      const ticks = sounds.filter(s => s.file.startsWith('reelTick'))
      if (!ticks.length || ticks.some((s, i) => i > 0 && s.at - ticks[i - 1].at < 20)) throw Error(`${name} ticks ${JSON.stringify(ticks)}`)
      if (page === slow && ticks[0].at < marks.start + 950) throw Error('The slow seat missed the download gate')
      report.push(`${name} ${ticks.length} ticks`)
    }
    return report.join(', ')
  },
}]
