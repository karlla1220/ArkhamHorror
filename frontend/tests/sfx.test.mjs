import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { setImmediate } from 'node:timers/promises'

const root = fileURLToPath(new URL('..', import.meta.url))

async function load(t, path) {
  const server = await createServer({ root, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  return server.ssrLoadModule('/src/arkham/' + path)
}

test('attack audio follows visible strikes, including the last shot but no health countdown ticks', async (t) => {
  const { attackSoundTimesMs: times, enemyDefeatTiming, strikesFor } = await load(t, 'ux/components/fx/fxTiming.ts')
  assert.deepEqual(times('blunt', 3), [0, 260, 520])
  assert.deepEqual(times('blade', 7), [45, 285, 525, 765, 1005])
  assert.deepEqual(times('firearm', 2), [250, 430])
  assert.deepEqual(times('spell', 1), [644])
  assert.deepEqual(times('spell', 5), [600])
  for (const frame of ['scene', 'faceoff']) {
    for (const fx of ['blade', 'blunt', 'firearm', 'spell', 'explosion']) {
      for (let n = 0; n <= 8; n++) {
        const timing = enemyDefeatTiming(n, fx, frame)
        const cues = times(fx, n, timing)
        assert.equal(cues.length, strikesFor(fx, n))
        assert.ok(cues.every((ms, i) => ms < timing.sceneMs && (i === 0 || ms > cues[i - 1])))
        if (n) assert.equal(cues.at(-1), timing.finisherAtMs + (fx === 'spell' ? 600 : fx === 'firearm' ? -60 : 0))
      }
    }
  }
})

test('a cold decode never replays expired cues, and hiding, muting or leaving cancels scheduled sounds', async (t) => {
  const started = []
  const stopped = []
  let now = 0
  const pending = Promise.withResolvers()
  let loads = 0
  class Context extends EventTarget {
    state = 'running'
    get currentTime() { return now / 1000 }
    decodeAudioData() { return {} }
    createGain() { return { gain: {}, connect() {} } }
    createBufferSource() {
      return {
        playbackRate: {}, connect: (level) => level,
        start: at => started.push(at), stop: () => stopped.push(now),
      }
    }
  }
  const doc = new EventTarget()
  const win = Object.assign(new EventTarget(), { AudioContext: Context })
  const sfx = await load(t, 'sfx.ts')
  for (const [name, value] of Object.entries({ document: doc, window: win, localStorage: { getItem: () => null }, fetch: async url => {
    if (url.includes('reelTick')) {
      loads++
      await pending.promise
    }
    return { ok: true, arrayBuffer: () => new ArrayBuffer(0) }
  } })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => before ? Object.defineProperty(globalThis, name, before) : delete globalThis[name])
  }
  t.mock.method(performance, 'now', () => now)
  sfx.preloadSfx('reelTick')
  for (const ms of [0, 120, 240, 280]) {
    now = ms
    sfx.playSfx('reelTick')
  }
  now = 300
  pending.resolve()
  await setImmediate()
  assert.equal(loads, 3)
  assert.deepEqual(started, [0.3])
  now = 500
  sfx.playHit(3, 2)
  await setImmediate()
  assert.deepEqual(started, [0.3, 0.5, 0.8])
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(stopped.length, 3)
  sfx.playSfx('hit')
  doc.hidden = false
  const controller = new AbortController()
  sfx.playSfx('cut', { delay: 0.4, signal: controller.signal })
  await setImmediate()
  controller.abort()
  assert.equal(stopped.length, 4)
  sfx.playSfx('gunshot', { delay: 0.6 })
  await setImmediate()
  win.dispatchEvent(new CustomEvent('arkham-setting-change', { detail: { key: 'arkhamSoundsDisabled', value: 'true' } }))
  assert.equal(stopped.length, 5)
  sfx.audioContext().state = 'suspended'
  sfx.playSfx('reelStop')
  await setImmediate()
  assert.deepEqual(started, [0.3, 0.5, 0.8, 0.9, 1.1])
})
