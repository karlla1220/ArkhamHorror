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
