import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { createServer } from 'vite'

// The card view's buttons: every choice a card is the source or target of, by entity id or card id.
test('choicesForEntity picks the choices on one card, source or target, skips Done', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  const { choicesForEntity } = await server.ssrLoadModule('/src/arkham/interpreter/interpretGameChoices.ts')
  const ref = (id, cardId = null) => ({ kind: 'card', id, cardId, cardCode: null, locationId: null, engagedInvestigatorIds: [], inPlay: false, inHand: true, isGhost: false })
  const choice = (index, extra) => ({ index, kind: 'option', sourceRef: null, targetRef: null, isSkipOrDone: false, ...extra })
  const hub = {
    allChoices: [
      choice(0, { kind: 'commit', targetRef: ref('card-a') }),
      choice(1, { kind: 'trigger', sourceRef: ref('asset-1', 'card-b') }),
      choice(2, { kind: 'target', targetRef: ref('card-c') }),
      choice(3, { kind: 'skip', sourceRef: ref('card-a'), isSkipOrDone: true }),
    ],
  }
  assert.deepEqual(choicesForEntity(hub, 'card-a').map((c) => c.index), [0])
  assert.deepEqual(choicesForEntity(hub, 'card-b').map((c) => c.index), [1], 'matches the card id of an entity')
  assert.deepEqual(choicesForEntity(hub, 'asset-1', 'card-x').map((c) => c.index), [1])
  assert.deepEqual(choicesForEntity(hub, null, undefined), [])
})
