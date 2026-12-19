import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { createPinia } from 'pinia'
import { createServer } from 'vite'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} }

// The blank strip over a place's printed title, with the name and subtitle from the card data.
test('SceneLocationTile: the title strip', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  const { default: Tile } = await server.ssrLoadModule('/src/arkham/ux/components/SceneLocationTile.vue')
  const html = (props) =>
    renderToString(createSSRApp({ render: () => h(Tile, { image: 'x.avif', shroud: 2, clues: 0, seed: 1, ...props }) }).use(createPinia()))

  const front = await html({ name: '기록실 [tdc_rune_m]', subname: '아침 [day]' })
  assert.match(front, /location-strip\.webp/)
  assert.match(front, /기록실 <span class="rune-M"><\/span>/, 'an icon in the name is drawn')
  assert.match(front, /아침 <span class="day-icon"><\/span>/, 'and in the subtitle')

  const back = await html({ name: '서재', unrevealed: true })
  assert.match(back, /location-strip-unrevealed\.webp/)
  assert.doesNotMatch(back, /scene-location__subname/)

  assert.doesNotMatch(await html({ name: null }), /location-strip/, 'a card the data does not know keeps its printed title')
})
