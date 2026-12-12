import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

// Roland is defeated and Daisy picks the new lead: the other seats' mirror names and
// pictures each portrait as the investigator it shows, as Daisy's own modal does.
test('a portrait choice mirrors as the investigator it shows', async t => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {} }
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { seatMirrorRows } = await server.ssrLoadModule('/src/arkham/seatWaiting.ts')
  const { investigatorPortrait } = await server.ssrLoadModule('/src/arkham/cardImages.ts')

  const inv = (id, playerId, title) => ({ id, playerId, cardCode: id, name: { title }, form: { tag: 'RegularForm' } })
  const game = {
    investigators: {
      c01002: inv('c01002', 'p-daisy', 'Daisy Walker'),
      c01005: inv('c01005', 'p-wendy', 'Wendy Adams'),
    },
    otherInvestigators: {},
    question: {
      'p-daisy': {
        tag: 'ChooseOne',
        choices: [
          { tag: 'PortraitLabel', investigatorId: 'c01002', messages: [] },
          { tag: 'PortraitLabel', investigatorId: 'c01005', messages: [] },
        ],
      },
    },
  }
  setActivePinia(createPinia())
  const rows = seatMirrorRows(game, 'p-daisy', (k) => k, null, 140)
  assert.deepEqual(rows.map((r) => r.title), ['Daisy Walker', 'Wendy Adams'])
  assert.deepEqual(rows.map((r) => r.image), [investigatorPortrait(game, 'c01002', '', 140), investigatorPortrait(game, 'c01005', '', 140)])
})
