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
  const board = (o) => ({ scenario: 'c01104', story: false, enemies: [], ...o, location: o.location ? [].concat(o.location) : [] })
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
