import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

// A Peril card is its drawer's alone while it resolves (interpreter/peril.ts).
test('a Peril card is hidden from the other seats while it resolves, with what its drawer is asked', async t => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {} }
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { hiddenPerils, resolvesHiddenPeril } = await server.ssrLoadModule('/src/arkham/interpreter/peril.ts')
  const { seatDoing, seatMirrorRows } = await server.ssrLoadModule('/src/arkham/seatWaiting.ts')
  const { forSeat } = await server.ssrLoadModule('/src/arkham/logNews.ts')
  const { skillTestCause } = await server.ssrLoadModule('/src/arkham/skillTestCause.ts')

  setActivePinia(createPinia())

  const inv = (id, playerId) => ({ id, playerId, cardCode: id, name: { title: id }, form: { tag: 'RegularForm' } })
  const gameWith = (treachery, modifiers = []) => ({
    investigators: { c01001: inv('c01001', 'p-roland'), c01002: inv('c01002', 'p-daisy') },
    otherInvestigators: {}, modifiers, cards: {},
    treacheries: { t1: { id: 't1', cardId: 'card-1', cardCode: 'c01135', drawnBy: 'c01001', peril: true, placement: { tag: 'Limbo' }, ...treachery } },
    question: { 'p-roland': { tag: 'ChooseOne', choices: [{ tag: 'Label', label: 'Spend 1 clue', messages: [] }] } },
  })
  const hidden = (game, viewer, solo) => hiddenPerils(game, viewer, solo).map((x) => x.id)

  const game = gameWith({})
  assert.deepEqual(hidden(game, 'p-daisy'), ['t1'])
  assert.deepEqual(hidden(game, 'p-roland'), [])
  assert.deepEqual(hidden(game, 'p-daisy', true), [])
  // A spectator has no seat.
  assert.deepEqual(hidden(game, ''), ['t1'])
  // Resolved: open to all. No Peril: never hidden.
  assert.deepEqual(hidden(gameWith({ placement: { tag: 'InThreatArea', contents: 'c01001' } }), 'p-daisy'), [])
  assert.deepEqual(hidden(gameWith({ peril: false }), 'p-daisy'), [])
  // Given to this draw by an effect: a modifier on the card.
  const given = [[{ tag: 'CardIdTarget', contents: 'card-1' }, [{ type: { tag: 'AddKeyword', contents: 'Peril' } }]]]
  assert.deepEqual(hidden(gameWith({ peril: false }, given), 'p-daisy'), ['t1'])

  const perils = hiddenPerils(game, 'p-daisy')
  assert.equal(resolvesHiddenPeril(perils, game, 'p-roland'), true)
  assert.equal(resolvesHiddenPeril(perils, game, 'p-daisy'), false)
  const seat = { playerId: 'p-roland', surface: 'genericChoice' }
  assert.equal(seatDoing(game, seat, perils, (k) => k), 'hud.turn.doing.peril')
  assert.equal(seatDoing(game, seat, [], (k) => k), 'hud.turn.doing.choosing')
  assert.deepEqual(seatMirrorRows(game, 'p-roland', perils, (k) => k, null, 140), [])
  assert.equal(seatMirrorRows(game, 'p-roland', [], (k) => k, null, 140).length, 1)

  const skillTest = { source: { tag: 'TreacherySource', contents: 't1' }, sourceCard: 'card-1', investigator: 'c01001', action: null }
  const cause = skillTestCause(game, skillTest, null, perils, 'Peril card')
  assert.deepEqual([cause.name, cause.art, cause.entityId], ['Peril card', null, null])
  assert.match(cause.image, /back/)
  assert.notEqual(skillTestCause(game, skillTest, null, [], 'Peril card').art, null)

  // The log: a row that names it reads 위험 카드, at any depth; the others stay the same object.
  const ref = (contents) => ({ tag: 'LogRefPart', contents: { cardId: null, entityId: null, ...contents } })
  const row = (vars, source = null) => ({ seq: 1, body: [{ tag: 'LogI18n', contents: ['log.testOpensVs', vars] }], source, children: [], audience: { tag: 'Everyone' } })
  const who = ref({ kind: 'RefInvestigator', entityId: 'c01001' })
  const opens = row({ investigator: who, target: { tag: 'LogList', contents: [ref({ kind: 'RefTreachery', entityId: 't1' })] } }, { kind: 'RefCard', cardId: 'card-1', entityId: null })
  const other = row({ investigator: who })
  const [seen, same] = forSeat([opens, other], 'p-daisy', perils)
  assert.deepEqual(seen.body[0].contents[1], { investigator: who, target: { tag: 'LogList', contents: [{ tag: 'LogI18n', contents: ['hud.peril.card', {}] }] } })
  assert.equal(seen.source, null)
  assert.equal(same, other)
  assert.equal(forSeat([opens], 'p-roland', [])[0], opens)
})
