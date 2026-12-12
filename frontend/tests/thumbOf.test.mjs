// thumbOf: a card image becomes its thumbnail only when thumbs/index.json lists it.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('thumbOf swaps only listed cards, and only card images', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {} }
  globalThis.fetch = async () => ({ json: async () => ({ cards: ['01001'], 'ko/cards': ['01020'] }) })
  setActivePinia(createPinia())
  const { thumbOf } = await server.ssrLoadModule('/src/arkham/cardImages.ts')

  assert.equal(thumbOf('/img/arkham/cards/01001.avif'), '/img/arkham/cards/01001.avif', 'full image until the index loads')
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(thumbOf('/img/arkham/cards/01001.avif'), '/img/arkham/thumbs/cards/01001.jpg')
  assert.equal(thumbOf('https://h/img/arkham/ko/cards/01020.avif'), 'https://h/img/arkham/thumbs/ko/cards/01020.jpg')
  assert.equal(thumbOf('/img/arkham/cards/09999.avif'), '/img/arkham/cards/09999.avif', 'not listed')
  assert.equal(thumbOf('/img/arkham/portraits/01001.jpg'), '/img/arkham/portraits/01001.jpg', 'not a card image')
})
