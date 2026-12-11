import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const card = (id, cardCode, extra = {}) => ({ tag: 'EncounterCard', contents: { id, cardCode, facedown: null, ...extra } })

function fixture() {
  return {
    treacheries: {
      t1: { id: 't1', cardCode: 'c01163', placement: { tag: 'AttachedToAgenda', contents: 'ag' } },
      t2: { id: 't2', cardCode: 'c01167', placement: { tag: 'NextToAgenda' } },
      t3: { id: 't3', cardCode: 'c01164', placement: { tag: 'NextToAgenda' } },
      t4: { id: 't4', cardCode: 'c01164', placement: { tag: 'NextToAgenda' } },
      t5: { id: 't5', cardCode: 'c01166', placement: { tag: 'NextToAct' } },
      t6: { id: 't6', cardCode: 'c01162', placement: { tag: 'AttachedToAct', contents: 'ac' } },
    },
    enemies: {
      e1: { id: 'e1', placement: { tag: 'NextToAgenda' } },
      e2: { id: 'e2', placement: { tag: 'AttachedToAgenda', contents: 'ag' } },
      e3: { id: 'e3', placement: { tag: 'AttachedToAgenda', contents: 'other' } },
      e4: { id: 'e4', placement: { tag: 'NextToAct' } },
      e5: { id: 'e5', placement: { tag: 'AtLocation', contents: 'loc' } },
    },
    events: {},
    stories: {},
    assets: {},
    scarletKeys: {},
    investigators: {
      i1: { id: 'i1', cardCode: 'c01001', placement: { tag: 'AttachedToAgenda', contents: 'ag' } },
    },
    scenario: {
      id: 'c02195',
      meta: { nextToAgendaOrder: ['t4', 't3', 't2'] },
      cardsNextToAgendaDeck: [],
      cardsUnderAgendaDeck: [card('u1', 'c02200')],
      cardsNextToActDeck: [card('n1', 'c01170')],
      cardsUnderActDeck: [card('u2', 'c01171')],
    },
  }
}

test('agenda and act hangers read their placements once, in order, grouped', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { agendaHangers, actHangers, hangCount, hangEntityIds } = await server.ssrLoadModule('/src/arkham/agendaActHangers.ts')
  const game = fixture()
  const agenda = { id: 'ag', treacheries: ['t1'] }
  const act = { id: 'ac', treacheries: ['t6'], keys: ['SkullKey'], cardsUnderneath: [card('u3', 'c01172')] }

  const ag = agendaHangers(game, agenda, true, false)
  const shape = ag.groups.map((g) => `${g.kind}:${g.relation}:${g.cardCode}:${hangCount(g)}`)
  // Attached first, then next-to in the scenario's recorded order (consecutive copies share a
  // strip), then the deck piles, then a parked investigator.
  assert.deepEqual(shape, [
    'treachery:attached:c01163:1',
    'treachery:next:c01164:2',
    'treachery:next:c01167:1',
    'cards:under:c02200:1',
    'investigator:under:c01001:1',
  ])
  assert.deepEqual(hangEntityIds(ag.groups[1]), ['t4', 't3'])
  // Blood on the Altar keeps the cards under the agenda hidden unless debug is on.
  assert.equal(ag.groups[3].hidden, true)
  assert.equal(agendaHangers(game, agenda, true, true).groups[3].hidden, false)
  // Enemies stand beside the banner instead of hanging: attached to this agenda, or next to the
  // agenda deck (first agenda only).
  assert.deepEqual(ag.besideEnemies, ['e1', 'e2'])

  // A second agenda gets only what is on itself: no deck piles, no next-to entities.
  const second = agendaHangers(game, { id: 'other', treacheries: [] }, false, false)
  assert.deepEqual(second.groups, [])
  assert.deepEqual(second.besideEnemies, ['e3'])

  const ac = actHangers(game, act, true)
  assert.deepEqual(ac.groups.map((g) => `${g.kind}:${g.relation}:${hangCount(g)}`), [
    'treachery:attached:1',
    'key:attached:1',
    'treachery:next:1',
    'cards:next:1',
    'cards:under:2',
  ])
  assert.deepEqual(hangEntityIds(ac.groups[4]), ['u2', 'u3'])
  assert.deepEqual(ac.besideEnemies, ['e4'])
  // A later act shows only the cards under itself.
  assert.deepEqual(actHangers(game, { ...act, treacheries: [], keys: [] }, false).groups.map((g) => hangEntityIds(g)), [['u3']])
})
