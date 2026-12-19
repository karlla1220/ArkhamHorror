import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test('music: the mood follows how far the agendas and acts have gone, darker near the doom threshold', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { musicMood } = await server.ssrLoadModule('/src/arkham/music.ts')
  const agenda = (step, threshold = 6) => ({ sequence: { step, side: 'A' }, modifiedDoomThreshold: threshold })
  const act = (number) => ({ sequence: { number, side: 'A' } })
  const game = (agendas, acts, totalDoom = 0) => ({
    agendas: Object.fromEntries(agendas.map((a, i) => [`g${i}`, a])),
    acts: Object.fromEntries(acts.map((a, i) => [`a${i}`, a])),
    totalDoom,
  })
  assert.equal(musicMood(game([], [])), 'explore')
  assert.equal(musicMood(game([agenda(1)], [act(1)])), 'explore')
  assert.equal(musicMood(game([agenda(1)], [act(2)])), 'tense')
  assert.equal(musicMood(game([agenda(2)], [act(1)])), 'tense')
  assert.equal(musicMood(game([agenda(3)], [act(1)])), 'dire')
  assert.equal(musicMood(game([agenda(1, 6)], [act(1)], 5)), 'tense')
  assert.equal(musicMood(game([agenda(1, null)], [act(1)], 9)), 'explore')
  assert.equal(musicMood(game([agenda(2, 6)], [act(3)], 5)), 'dire')
})

test('music: a scenario soundtrack plays the chapter its board names, the prologue on the story screen', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { scenarioCue } = await server.ssrLoadModule('/src/arkham/scenarioMusic.ts')
  const board = (o) => ({ scenario: 'c01104', story: false, enemies: [], stages: [], ...o, location: o.location ? [].concat(o.location) : [] })
  const title = (o, playing = null) => scenarioCue(board(o), playing)?.title ?? null
  assert.equal(title({ scenario: 'c99999' }), null)
  assert.equal(title({ story: true, location: 'Study' }), 'Prologue')
  assert.equal(title({ location: 'Study' }), 'Study')
  assert.equal(title({ location: 'Parlor' }), 'The Parlor')
  assert.equal(title({ location: 'Parlor', enemies: ['Ghoul Minion', 'The Ghoul Priest'] }), 'The Ghoul Priest')
  const cellar = scenarioCue(board({ location: 'Cellar' }), null)
  assert.deepEqual([cellar.start, cellar.end], [2190, 2865])
  assert.equal(title({ location: 'Somewhere Else' }, cellar), 'Cellar') // nothing named: what plays keeps playing
  assert.equal(title({ location: 'Somewhere Else' }), 'Study')
  assert.equal(title({ scenario: 'c01120', location: "St. Mary's Hospital" }), "St. Mary's Hospital")
  assert.equal(title({ scenario: 'c01120', location: 'Southside' }), "Southside's Church")
  assert.equal(title({ scenario: 'c01142', enemies: ['Umôrdhoth'] }), 'Umôrdhoth')
  assert.equal(title({ scenario: 'c01142', location: ['Arkham Woods Cliffside', 'Arkham Woods'] }), 'The Arkham Woods-Cliffside')
  assert.equal(title({ scenario: 'c01120', location: ['Southside Historical Society', 'Southside'] }), "Southside's Church")
})

test('music: an album track is named by the board too, and hands over to the next when it ends', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { scenarioCue, cueAfter, markUnplayable } = await server.ssrLoadModule('/src/arkham/scenarioMusic.ts')
  const cue = (scenario, o = {}, playing = null) => scenarioCue({ scenario, story: false, enemies: [], location: [], stages: [], ...o }, playing)
  // The Last King: Luke S. Doveson's pieces, then the album.
  const late = cue('c03061', { stages: ['Discovering the Truth', 'Fashionably Late'] })
  assert.deepEqual([late.title, late.end, late.artist], ['Discovering the Truth', null, 'The Arkham Horrors'])
  assert.equal(cue('c03061', { story: true }).title, '1452 Atlantic Avenue')
  assert.equal(cue('c03061', { location: ['Courtyard'], stages: ['Fashionably Late'] }).title, 'The Courtyard')
  assert.equal(cue('c52021', { enemies: ['Constance Dumaine'], location: ['Courtyard'] }).artist, 'Luke S. Doveson')
  // A mix is cut by acts as well.
  assert.equal(cue('c03043', { stages: ['The Stranger', 'The Third Act'] }).title, 'After the Stranger')
  // The next track, and from the last one the first.
  const next = cueAfter('c03061', late)
  assert.equal(next.title, 'Sickening Reality')
  assert.equal(cue('c03061', {}, next), next)
  const all = [cue('c03061', { story: true })]
  while (cueAfter('c03061', all.at(-1)) !== all[0]) all.push(cueAfter('c03061', all.at(-1)))
  assert.equal(all.length, 20)
  // A video that will not play is passed over; a scenario with none left has no soundtrack.
  markUnplayable(next.video)
  assert.equal(cueAfter('c03061', late).title, 'The Terrifying Truth')
  markUnplayable(cue('c71001').video)
  assert.equal(cue('c71001'), null)
})

test('music: the player hands over when a track ends, and a volume change during the fade does not lose the next one', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const calls = []
  let events
  class Player {
    constructor(_, o) {
      events = o.events
      queueMicrotask(() => events.onReady())
    }
    loadVideoById({ videoId }) { calls.push(`load ${videoId}`) }
    seekTo(s) { calls.push(`seek ${s}`) }
    playVideo() {}
    pauseVideo() {}
    setVolume() {}
    getCurrentTime() { return 0 }
    getPlayerState() { return 1 }
    destroy() {}
  }
  Object.assign(globalThis, {
    window: { YT: { Player }, addEventListener() {} },
    document: { createElement: () => ({}) },
    location: { origin: 'http://test' },
  })
  t.after(() => ['window', 'document', 'location'].forEach((k) => delete globalThis[k]))
  const yt = await server.ssrLoadModule('/src/arkham/youtubeMusic.ts')
  const cue = (video, start = 0, end = null) => ({ video, start, end, title: video, artist: '' })
  const faded = () => new Promise((r) => setTimeout(r, 1800))
  const [over, refused] = [[], []]
  yt.onTrackEnd((c) => over.push(c.video))
  yt.onUnplayable((v) => refused.push(v))
  yt.setHost({ replaceChildren() {} })
  t.after(() => yt.setHost(null))

  await yt.playCue(cue('a'), 35)
  events.onStateChange({ data: 0 }) // ended
  assert.deepEqual(over, ['a'])
  void yt.playCue(cue('b'), 35)
  void yt.playCue(cue('b'), 12) // ducked while 'a' still fades out
  events.onStateChange({ data: 0 }) // 'a' running out now must not skip 'b'
  await faded()
  assert.deepEqual([calls, over], [['load b'], ['a']])
  events.onError({ data: 5 }) // the player's own: the track is over
  events.onError({ data: 150 }) // not embeddable: the video is out
  assert.deepEqual([over, refused], [['a', 'b'], ['b']])
  void yt.playCue(cue('mix', 10, 20), 35)
  await faded()
  events.onStateChange({ data: 0 })
  assert.deepEqual([calls, over], [['load b', 'load mix', 'seek 10'], ['a', 'b']]) // a chapter loops
})
