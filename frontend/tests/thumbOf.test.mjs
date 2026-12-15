// thumbOf: a card image becomes its thumbnail, at the size it is drawn, only when thumbs/index.json lists it.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('thumbOf swaps only listed cards, and only card images', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {} }
  globalThis.fetch = async () => ({ json: async () => ({ sides: [600, 75, 300, 150], cards: ['01001'], 'ko/cards': ['01020'] }) })
  setActivePinia(createPinia())
  const { thumbOf, fullOf, thumbIndexLoaded } = await server.ssrLoadModule('/src/arkham/thumbs.ts')
  await thumbIndexLoaded
  assert.equal(thumbOf('/img/arkham/cards/01001.avif', 200), '/img/arkham/thumbs/300/cards/01001.jpg', 'the smallest size that covers it')
  assert.equal(thumbOf('/img/arkham/ko/cards/01020.avif', 40), '/img/arkham/thumbs/75/ko/cards/01020.jpg')
  assert.equal(thumbOf('/img/arkham/cards/01001.avif', 900), '/img/arkham/thumbs/600/cards/01001.jpg', 'past the largest: the largest')
  globalThis.devicePixelRatio = 2
  assert.equal(thumbOf('/img/arkham/cards/01001.avif', 200), '/img/arkham/thumbs/600/cards/01001.jpg', 'a 2x screen')
  delete globalThis.devicePixelRatio
  assert.equal(thumbOf('https://cdn/img/arkham/ko/cards/01020.avif', 40), 'https://cdn/img/arkham/ko/cards/01020.avif', 'another host has no thumbs')
  assert.equal(thumbOf('/img/arkham/cards/09999.avif', 40), '/img/arkham/cards/09999.avif', 'not listed')
  assert.equal(thumbOf('/img/arkham/portraits/01001.jpg', 40), '/img/arkham/portraits/01001.jpg', 'not a card image')
  // fullOf undoes it: the magnifier shows the card image a hand card's thumbnail stands for.
  assert.equal(fullOf('http://h/img/arkham/thumbs/300/ko/cards/01025.jpg'), 'http://h/img/arkham/ko/cards/01025.avif')
  assert.equal(fullOf(thumbOf('/img/arkham/cards/01001.avif', 200)), '/img/arkham/cards/01001.avif')
  assert.equal(fullOf('/img/arkham/portraits/01001.jpg'), '/img/arkham/portraits/01001.jpg', 'not a thumbnail')
})
