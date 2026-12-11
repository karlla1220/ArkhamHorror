import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const library = resolve(projectRoot, '../backend/arkham-api/library/Arkham')

const haskellFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? haskellFiles(resolve(dir, e.name)) : e.name.endsWith('.hs') ? [resolve(dir, e.name)] : [],
  )

async function load(t) {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  return server.ssrLoadModule('/src/arkham/interpreter/logPlayback.ts')
}

test('log playback: every log key the engine writes has a place', async (t) => {
  const { LOG_PLAY_KINDS, isLogPartKey } = await load(t)
  const keys = new Set()
  for (const file of haskellFiles(library)) {
    for (const [, key] of readFileSync(file, 'utf8').matchAll(/"(log\.[A-Za-z][A-Za-z0-9.]*)"/g)) {
      if (!isLogPartKey(key) && !key.endsWith('.')) keys.add(key)
    }
  }
  assert.ok(keys.size > 100, `found only ${keys.size} engine log keys`)
  const unplaced = [...keys].filter((k) => !(k in LOG_PLAY_KINDS)).sort()
  assert.deepEqual(unplaced, [], 'engine log keys missing from LOG_PLAY_KINDS')
})

test('log playback: a test is decided on its screen, its result and what follows play', async (t) => {
  const { logPlayback } = await load(t)
  // The Ghoul Priest attacked and defeated, as the live engine wrote it.
  const test = 'skillTest:7c8b0654'
  const row = (seq, key, role = null, group = test) => ({
    seq,
    step: seq,
    body: [{ tag: 'LogI18n', contents: [key, {}] }],
    group: role ? { id: group, role } : null,
  })
  const log = [
    row(21, 'log.enemySpawnedAt'),
    row(22, 'log.testOpensAgainst', 'GroupHeader'),
    row(23, 'log.movesTo', 'GroupMember'), // a fast card played into the test
    row(26, 'log.drawsChaosTokens', 'GroupMember'),
    row(27, 'log.testBreakdown', 'GroupMember'),
    row(28, 'log.skillTestPassedAgainst', 'GroupSummary'),
    row(29, 'log.takesDamageFrom', 'GroupMember'),
    row(30, 'log.defeatedBy', 'GroupMember'),
    row(31, 'log.triggersForcedAbility', 'GroupMember'),
    row(32, 'log.actAdvances', 'GroupMember'),
    row(33, 'log.turn'),
    row(34, 'log.eliminated'),
  ]
  const played = log.map((e) => [e.seq, logPlayback(e, log)]).filter(([, k]) => k)
  assert.deepEqual(played, [
    [21, 'shown'],
    [28, 'shown'],
    [29, 'shown'],
    [30, 'scene'],
    [31, 'shown'],
    [32, 'scene'],
    [33, 'marker'],
    [34, 'scene'],
  ])
  // Still being decided: no result row yet, so the fast card's move stays on the test screen.
  assert.equal(logPlayback(log[2], log.slice(0, 5)), null)
  // A test nested in a card's block is still found by its own segment.
  const nested = [
    row(40, 'log.testOpens', 'GroupHeader', `cardPlay:x/${test}2`),
    row(41, 'log.skillTestPassed', 'GroupSummary', `cardPlay:x/${test}2`),
    row(42, 'log.discoveredCluesAt', 'GroupMember', `cardPlay:x/${test}2`),
  ]
  assert.deepEqual(nested.map((e) => logPlayback(e, nested)), [null, 'shown', 'shown'])
})

test('log playback: every played key has its board effect, and only played keys do', async (t) => {
  const { LOG_BOARD_EFFECTS, LOG_PLAY_KINDS } = await load(t)
  const played = Object.keys(LOG_PLAY_KINDS).filter((k) => !['hidden', 'testScreen'].includes(LOG_PLAY_KINDS[k]))
  assert.deepEqual(played.filter((k) => !(k in LOG_BOARD_EFFECTS)), [], 'played keys missing from LOG_BOARD_EFFECTS')
  assert.deepEqual(Object.keys(LOG_BOARD_EFFECTS).filter((k) => !played.includes(k)), [], 'LOG_BOARD_EFFECTS keys that never play')
})

test('log playback: threat rows are the scenario acting on an investigator or the clock running down', async (t) => {
  const { logBoardEffect } = await load(t)
  const ref = (kind, entityId) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode: null, cardId: null, faceDown: false } })
  const row = (key, vars = {}) => ({ seq: 1, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  assert.equal(logBoardEffect(row('log.enemyAttacks', { enemy: ref('RefEnemy', 'e1') })), 'threat')
  assert.equal(logBoardEffect(row('log.drawsTreachery')), 'threat')
  assert.equal(logBoardEffect(row('log.takesHorrorFrom')), 'threat')
  assert.equal(logBoardEffect(row('log.agendaAdvances')), 'threat')
  assert.equal(logBoardEffect(row('log.placesDoom')), 'threat')
  assert.equal(logBoardEffect(row('log.removesDoom')), 'ring')
  assert.equal(logBoardEffect(row('log.movesTo')), 'ring')
  assert.equal(logBoardEffect(row('log.discoveredCluesAt')), 'ring')
  // A defeat is a threat when one of ours went down, not when an enemy did.
  assert.equal(logBoardEffect(row('log.defeated', { target: ref('RefInvestigator', 'i1') })), 'threat')
  assert.equal(logBoardEffect(row('log.defeated', { target: ref('RefAsset', 'a1') })), 'threat')
  assert.equal(logBoardEffect(row('log.defeatedBy', { target: ref('RefEnemy', 'e1') })), 'ring')
})

test('log playback: an enemy taking damage is shot, one of ours taking it is a threat', async (t) => {
  const { logBoardEffect, logDamageAmount } = await load(t)
  const ref = (kind, entityId) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode: null, cardId: null, faceDown: false } })
  const num = (n) => ({ tag: 'LogNumber', contents: n })
  const row = (key, vars = {}) => ({ seq: 1, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  for (const key of ['log.takesDamage', 'log.takesDamageFrom', 'log.takesDamageAndHorror', 'log.takesDamageAndHorrorFrom']) {
    assert.equal(logBoardEffect(row(key, { target: ref('RefEnemy', 'e1') })), 'gunshot', key)
    assert.equal(logBoardEffect(row(key, { target: ref('RefInvestigator', 'i1') })), 'threat', key)
    assert.equal(logBoardEffect(row(key, { target: ref('RefAsset', 'a1') })), 'threat', key)
  }
  // The attack's FX is picked by its source (ATTACK_FX_BY_SOURCE); none listed is a gunshot.
  const weapon = { tag: 'LogRefPart', contents: { kind: 'RefAsset', entityId: 'a1', cardCode: 'c01016', cardId: null, faceDown: false } }
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), source: weapon })), 'gunshot')
  // The amount is the row's own: `count` for damage only, `damage` beside horror.
  assert.equal(logDamageAmount(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), count: num(2) })), 2)
  assert.equal(logDamageAmount(row('log.takesDamageAndHorror', { target: ref('RefEnemy', 'e1'), damage: num(3), horror: num(1) })), 3)
  assert.equal(logDamageAmount(row('log.takesHorror', { count: num(2) })), 0)
  assert.equal(logDamageAmount(row('log.movesTo')), 0)
})

test("log playback: an enemy's defeat scene replays the shot that killed it, if one did", async (t) => {
  const { killingShot } = await load(t)
  const ref = (kind, entityId, cardId = null) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode: null, cardId, faceDown: false } })
  const num = (n) => ({ tag: 'LogNumber', contents: n })
  const row = (seq, key, vars = {}) => ({ seq, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  const shot = (seq, target, n) => row(seq, 'log.takesDamageFrom', { target, count: num(n) })
  const defeat = row(9, 'log.defeatedBy', { target: ref('RefEnemy', 'e1') })
  // The nearest damage row before it on the same enemy, by entity or card id.
  assert.deepEqual(killingShot(defeat, [shot(5, ref('RefEnemy', 'e1'), 1), shot(7, ref('RefEnemy', 'e1'), 2), defeat]), { fx: 'gunshot', amount: 2 })
  assert.deepEqual(killingShot(row(9, 'log.defeated', { target: ref('RefEnemy', null, 'card-1') }), [shot(8, ref('RefEnemy', 'e1', 'card-1'), 3)]), { fx: 'gunshot', amount: 3 })
  // Another enemy's damage, damage after it, or no damage at all: no shot.
  assert.equal(killingShot(defeat, [shot(8, ref('RefEnemy', 'e2'), 2), defeat]), null)
  assert.equal(killingShot(defeat, [defeat, shot(10, ref('RefEnemy', 'e1'), 2)]), null)
  assert.equal(killingShot(defeat, [row(8, 'log.discarded', { target: ref('RefEnemy', 'e1') }), defeat]), null)
  // One of ours defeated is not shot.
  assert.equal(killingShot(row(9, 'log.defeated', { target: ref('RefInvestigator', 'i1') }), [shot(8, ref('RefInvestigator', 'i1'), 2)]), null)
})

test('log playback: a card ref with no entity id is known by its card id', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { logRefId } = await server.ssrLoadModule('/src/arkham/logNews.ts')
  const ref = (entityId, cardId) => ({ tag: 'LogRefPart', contents: { kind: 'RefTreachery', entityId, cardCode: '01163', cardId, faceDown: false } })
  assert.equal(logRefId(ref(null, 'card-1')), 'card-1')
  assert.equal(logRefId(ref('entity-1', 'card-1')), 'entity-1')
  assert.equal(logRefId(ref(null, null)), null)
  assert.equal(logRefId({ tag: 'LogText', contents: 'x' }), null)
})

test('board highlight: a playing row lights its places alongside hover, apart from it', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { createBoardHighlightStore } = await server.ssrLoadModule('/src/arkham/composables/useBoardHighlight.ts')
  const s = createBoardHighlightStore()
  s.setHoverIds(['hovered'])
  s.setPlaying({ ids: ['moved-to'], effect: 'ring' })
  assert.equal(s.isHighlighted('hovered'), true)
  assert.equal(s.isHighlighted('moved-to'), true)
  assert.equal(s.isHovered('moved-to'), false)
  assert.equal(s.isPlayingThreat('moved-to'), false)
  // The next row is a threat: its places are threat ones, the last row's are gone.
  s.setPlaying({ ids: ['attacker'], effect: 'threat' })
  assert.equal(s.isHighlighted('moved-to'), false)
  assert.equal(s.isPlayingThreat('attacker'), true)
  assert.equal(s.isHighlighted('attacker'), true)
  s.clearPlaying()
  assert.equal(s.isHighlighted('attacker'), false)
  assert.equal(s.isPlayingThreat('attacker'), false)
  // Hover survives playback ending.
  assert.equal(s.isHighlighted('hovered'), true)
})

test('board highlight: a gunshot row marks its places with the damage, and clears', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { createBoardHighlightStore } = await server.ssrLoadModule('/src/arkham/composables/useBoardHighlight.ts')
  const s = createBoardHighlightStore()
  s.setPlaying({ ids: ['enemy-1', 'roland'], effect: 'gunshot', primary: 'enemy-1', amount: 2 })
  // An enemy is known by its entity id or its card id.
  assert.equal(s.shotOf('enemy-1', 'card-1'), 2)
  assert.equal(s.shotOf(null, 'enemy-1'), 2)
  // Only the one hit is shot; the attacker rings.
  assert.equal(s.shotOf('roland'), 0)
  assert.equal(s.isHighlighted('roland'), true)
  assert.equal(s.isPlayingThreat('enemy-1'), false)
  assert.equal(s.isPlayingPrimary('enemy-1'), true)
  s.setPlaying({ ids: ['loc'], effect: 'ring' })
  assert.equal(s.shotOf('enemy-1'), 0)
  s.setPlaying({ ids: ['enemy-1'], effect: 'gunshot', primary: 'enemy-1', amount: 1 })
  assert.equal(s.shotOf('enemy-1'), 1)
  s.clearPlaying()
  assert.equal(s.shotOf('enemy-1'), 0)
  assert.equal(s.isHighlighted('enemy-1'), false)
})

test('log playback: the row that only repeats this seat\'s click is found, nothing else', async (t) => {
  const { echoedRow, LOG_ECHOES, LOG_PLAY_KINDS } = await load(t)
  for (const key of Object.keys(LOG_ECHOES)) assert.equal(LOG_PLAY_KINDS[key], 'shown', `${key} is not a played row`)
  const ref = (kind, entityId, cardId = null) => ({ tag: 'LogRefPart', contents: { kind, name: '', cardCode: null, cardId, entityId, faceDown: false } })
  const roland = ref('RefInvestigator', 'roland')
  const row = (seq, key, vars) => ({ seq, step: 1, body: [{ tag: 'LogI18n', contents: [key, vars] }], group: null })
  const choice = (o) => ({ kind: 'action', actionCategory: null, triggerKind: null, ability: null, highlightIds: [], ...o })
  const resource = choice({ actionCategory: 'resource' })
  const toHallway = choice({ actionCategory: 'move', highlightIds: ['hallway'] })
  const cache = choice({ actionCategory: 'playCard', highlightIds: ['cache-card'] })

  // The resource action: the attack of opportunity plays, the gain it says back does not.
  const resourceRows = [
    row(1, 'log.enemyAttacks', { enemy: ref('RefEnemy', 'ghoul') }),
    row(2, 'log.takesDamageFrom', { target: roland, count: { tag: 'LogNumber', contents: 1 } }),
    row(3, 'log.gainsResources', { investigator: roland, count: { tag: 'LogNumber', contents: 1 } }),
  ]
  assert.equal(echoedRow(resourceRows, [resource, toHallway], 'roland'), 3)
  // Another investigator's gain, or a gain with no resource action on offer (upkeep), plays.
  assert.equal(echoedRow(resourceRows, [toHallway], 'roland'), null)
  assert.equal(echoedRow(resourceRows, [resource], 'daisy'), null)
  // One click says back one row: upkeep's gain after the resource action still plays.
  assert.equal(echoedRow([...resourceRows, row(4, 'log.gainsResources', { investigator: roland })], [resource], 'roland'), 3)

  // A move to the place picked, not to another.
  assert.equal(echoedRow([row(5, 'log.movesTo', { investigator: roland, location: ref('RefLocation', 'hallway') })], [toHallway], 'roland'), 5)
  assert.equal(echoedRow([row(6, 'log.movesTo', { investigator: roland, location: ref('RefLocation', 'attic') })], [toHallway], 'roland'), null)
  // A card played: its play is the click, what it does is news.
  const cacheRows = [
    row(7, 'log.gainsResources', { investigator: roland, count: { tag: 'LogNumber', contents: 3 } }),
    row(8, 'log.playsCard', { investigator: roland, card: ref('RefCard', null, 'cache-card') }),
  ]
  assert.equal(echoedRow(cacheRows, [cache], 'roland'), 8)
  // A forced ability was nobody's click.
  const dog = choice({ kind: 'trigger', triggerKind: 'reaction', ability: {}, highlightIds: ['dog'] })
  assert.equal(echoedRow([row(9, 'log.triggersForcedAbility', { investigator: roland, source: ref('RefAsset', 'dog') })], [dog], 'roland'), null)
  assert.equal(echoedRow([row(10, 'log.triggersAbility', { investigator: roland, source: ref('RefAsset', 'dog') })], [dog], 'roland'), 10)
})
