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
    row(35, 'log.drawsChaosTokens'), // revealed outside a test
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
    [35, 'shown'],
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

test('log playback: every played key has its sound, and only played keys do', async (t) => {
  const { LOG_SOUNDS, LOG_PLAY_KINDS, logSound } = await load(t)
  const played = Object.keys(LOG_PLAY_KINDS).filter((k) => !['hidden', 'testScreen'].includes(LOG_PLAY_KINDS[k]))
  assert.deepEqual(played.filter((k) => !(k in LOG_SOUNDS)), [], 'played keys missing from LOG_SOUNDS')
  assert.deepEqual(Object.keys(LOG_SOUNDS).filter((k) => !played.includes(k)), [], 'LOG_SOUNDS keys that never play')
  const ref = (kind, cardCode = null) => ({ tag: 'LogRefPart', contents: { kind, entityId: 'x', cardCode, cardId: null, faceDown: false } })
  const row = (key, vars = {}) => ({ seq: 1, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  const traits = (code) => ({ '01016': 'Item. Weapon. Firearm.', '01020': 'Item. Weapon. Melee.', '01060': 'Spell.' }[code])
  assert.equal(logSound(row('log.takesDamage', { target: ref('RefEnemy') }), traits), 'hit')
  assert.equal(logSound(row('log.takesDamageFrom', { target: ref('RefEnemy'), source: ref('RefAsset', 'c01016') }), traits), 'gunshot')
  assert.equal(logSound(row('log.takesDamageFrom', { target: ref('RefEnemy'), source: ref('RefAsset', 'c01020') }), traits), 'cut')
  assert.equal(logSound(row('log.takesDamageFrom', { target: ref('RefEnemy'), source: ref('RefAsset', 'c01060') }), traits), 'spellHit')
  assert.equal(logSound(row('log.takesDamage', { target: ref('RefInvestigator') }), traits), 'claw')
  assert.equal(logSound(row('log.takesHorror', { target: ref('RefInvestigator') }), traits), 'horror')
  assert.equal(logSound(row('log.defeated', { target: ref('RefEnemy') })), 'stamp')
  assert.equal(logSound(row('log.defeated', { target: ref('RefInvestigator') })), 'loss')
  assert.equal(logSound(row('log.skillTestPassed')), null)
})

test('log playback: an ability sounds at the press, and its own row stays silent', async (t) => {
  const { pressSound, echoSound } = await load(t)
  const ability = (over = {}) => ({ ability: {}, isBasic: false, triggerKind: null, ...over })
  assert.equal(pressSound(ability()), 'ability')
  assert.equal(pressSound(ability({ triggerKind: 'reaction' })), 'ability')
  assert.equal(pressSound(ability({ triggerKind: 'forced' })), 'select')
  assert.equal(pressSound(ability({ isBasic: true })), 'select')
  assert.equal(pressSound(ability({ ability: null })), 'select')
  assert.equal(pressSound(undefined), 'select')
  const row = (key) => ({ seq: 1, body: [{ tag: 'LogI18n', contents: [key, {}] }] })
  assert.equal(echoSound(row('log.activatesAbility')), null)
  assert.equal(echoSound(row('log.triggersAbility')), null)
  assert.equal(echoSound(row('log.playsCard')), 'cardPlay')
})

test('log playback: threat rows are the scenario acting on an investigator or the clock running down', async (t) => {
  const { logBoardEffect } = await load(t)
  const ref = (kind, entityId) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode: null, cardId: null, faceDown: false } })
  const row = (key, vars = {}) => ({ seq: 1, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  assert.equal(logBoardEffect(row('log.enemyAttacks', { enemy: ref('RefEnemy', 'e1') })), 'threat')
  assert.equal(logBoardEffect(row('log.retaliate', { enemy: ref('RefEnemy', 'e1') })), 'threat')
  assert.equal(logBoardEffect(row('log.drawsTreachery')), 'threat')
  assert.equal(logBoardEffect(row('log.takesHorrorFrom', { target: ref('RefEnemy', 'e1') })), 'threat')
  assert.equal(logBoardEffect(row('log.takesHorrorFrom', { target: ref('RefInvestigator', 'i1') })), 'hit')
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

test('log playback: enemy damage classifies by traits or by its card into AttackFx kinds; ally damage/horror is hit', async (t) => {
  const { logBoardEffect, logDamageAmount, logHorrorAmount, attackFxFromTraits } = await load(t)
  const ref = (kind, entityId, cardCode = null) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode, cardId: null, faceDown: false } })
  const num = (n) => ({ tag: 'LogNumber', contents: n })
  const row = (key, vars = {}) => ({ seq: 1, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  const traits = (code) => ({
    '01016': 'Item. Weapon. Firearm.',
    '01020': 'Item. Weapon. Melee.',
    '01060': 'Spell.',
    '02028': 'Ritual.',
    '01021': 'Ally. Police.',
  }[code])
  assert.equal(attackFxFromTraits('Item. Weapon. Firearm.'), 'firearm')
  assert.equal(attackFxFromTraits('Item. Weapon. Ranged.'), 'firearm')
  assert.equal(attackFxFromTraits('Item. Weapon. Melee.'), 'blade')
  assert.equal(attackFxFromTraits('Spell.'), 'spell')
  assert.equal(attackFxFromTraits('Ritual.'), 'spell')
  assert.equal(attackFxFromTraits('Ally. Police.'), 'blunt')
  assert.equal(attackFxFromTraits(undefined), 'blunt')

  for (const key of ['log.takesDamage', 'log.takesDamageFrom', 'log.takesDamageAndHorror', 'log.takesDamageAndHorrorFrom']) {
    assert.equal(logBoardEffect(row(key, { target: ref('RefEnemy', 'e1') }), traits), 'blunt', key)
    assert.equal(logBoardEffect(row(key, { target: ref('RefInvestigator', 'i1') }), traits), 'hit', key)
    assert.equal(logBoardEffect(row(key, { target: ref('RefAsset', 'a1') }), traits), 'hit', key)
  }
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), source: ref('RefAsset', 'a1', 'c01016') }), traits), 'firearm')
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), source: ref('RefAsset', 'a2', 'c01020') }), traits), 'blade')
  // A club is Melee like a knife; its own entry (ATTACK_FX_BY_SOURCE) keeps it from cutting.
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), source: ref('RefAsset', 'a5', 'c01074') }), () => 'Item. Weapon. Melee.'), 'blunt')
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), source: ref('RefAsset', 'a3', 'c01060') }), traits), 'spell')
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), source: ref('RefAsset', 'a4', 'c01021') }), traits), 'blunt')
  // The cards the engine marks with UIModifier Explosion blow up, whatever their traits say.
  const from = (code, n = 3) => logBoardEffect(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), source: ref('RefEvent', 'x', code), count: num(n) }), () => 'Tactic.')
  for (const code of ['c01024', 'c01524', 'c50002', 'c60129', 'c08616']) assert.equal(from(code), 'explosion', code)
  // Makeshift Trap: Explosive Device's 3 damage, not Poisonous's 1 from the same source.
  assert.deepEqual([from('c09100', 3), from('c09100', 1)], ['explosion', 'blunt'])
  // On one of ours the same cards blow up too (Makeshift Trap: whatever the points of one row).
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefInvestigator', 'i1'), source: ref('RefEvent', 'x', 'c01024'), count: num(3) })), 'blast')
  assert.equal(logBoardEffect(row('log.takesDamageFrom', { target: ref('RefAsset', 'a1'), source: ref('RefEvent', 'x', 'c09100'), count: num(1) })), 'blast')
  // The amounts are the row's own: `count` for single kind, `damage`/`horror` beside each other.
  assert.equal(logDamageAmount(row('log.takesDamageFrom', { target: ref('RefEnemy', 'e1'), count: num(2) })), 2)
  assert.equal(logDamageAmount(row('log.takesDamageAndHorror', { target: ref('RefEnemy', 'e1'), damage: num(3), horror: num(1) })), 3)
  assert.equal(logDamageAmount(row('log.takesHorror', { count: num(2) })), 0)
  assert.equal(logDamageAmount(row('log.movesTo')), 0)
  assert.equal(logHorrorAmount(row('log.takesHorrorFrom', { target: ref('RefInvestigator', 'i1'), count: num(2) })), 2)
  assert.equal(logHorrorAmount(row('log.takesDamageAndHorrorFrom', { target: ref('RefInvestigator', 'i1'), damage: num(1), horror: num(3) })), 3)
  assert.equal(logHorrorAmount(row('log.takesDamage', { count: num(2) })), 0)
})

test("log playback: an enemy's defeat pairs with the killing hit in the same batch", async (t) => {
  const { killingShot, defeatedByDamage } = await load(t)
  const ref = (kind, entityId, cardId = null, cardCode = null) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode, cardId, faceDown: false } })
  const num = (n) => ({ tag: 'LogNumber', contents: n })
  const row = (seq, key, vars = {}) => ({ seq, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  const traits = (code) => ({ '01016': 'Item. Weapon. Firearm.', '01020': 'Item. Weapon. Melee.' }[code])
  const shot = (seq, target, n, source = null) => row(seq, 'log.takesDamageFrom', { target, count: num(n), ...(source ? { source } : {}) })
  const defeat = row(9, 'log.defeatedBy', { target: ref('RefEnemy', 'e1') })
  const hit1 = shot(5, ref('RefEnemy', 'e1'), 1, ref('RefAsset', 'w1', null, 'c01020'))
  const hit2 = shot(7, ref('RefEnemy', 'e1'), 2, ref('RefAsset', 'w2', null, 'c01016'))
  const batch = [hit1, hit2, defeat]
  // The nearest damage row before it on the same enemy, by entity or card id.
  assert.deepEqual(killingShot(defeat, batch, traits), { fx: 'firearm', amount: 2 })
  assert.deepEqual(killingShot(row(9, 'log.defeated', { target: ref('RefEnemy', null, 'card-1') }), [shot(8, ref('RefEnemy', 'e1', 'card-1'), 3)], traits), { fx: 'blunt', amount: 3 })
  // Only the final killing hit pairs forward with the defeat row.
  assert.equal(defeatedByDamage(hit1, batch), null)
  assert.equal(defeatedByDamage(hit2, batch), defeat)
  // Another enemy's damage, damage after it, or no damage at all: no shot.
  assert.equal(killingShot(defeat, [shot(8, ref('RefEnemy', 'e2'), 2), defeat], traits), null)
  assert.equal(killingShot(defeat, [defeat, shot(10, ref('RefEnemy', 'e1'), 2)], traits), null)
  assert.equal(killingShot(defeat, [row(8, 'log.discarded', { target: ref('RefEnemy', 'e1') }), defeat], traits), null)
  // One of ours defeated is not shot.
  assert.equal(killingShot(row(9, 'log.defeated', { target: ref('RefInvestigator', 'i1') }), [shot(8, ref('RefInvestigator', 'i1'), 2)], traits), null)
})

test('log playback: enemyDefeatCause classifies the 4-way defeat', async (t) => {
  const { enemyDefeatCause } = await load(t)
  const ref = (kind, entityId, cardCode = null) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode, cardId: null, faceDown: false } })
  const num = (n) => ({ tag: 'LogNumber', contents: n })
  const row = (seq, key, vars = {}) => ({ seq, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  const traits = (code) => ({
    '01016': 'Item. Weapon. Firearm.',
    '01020': 'Item. Weapon. Melee.',
    '01060': 'Spell.',
  }[code])

  const enemy = ref('RefEnemy', 'e1')
  // Lethal damage hit takes precedence for cause classification.
  const hitBlade = row(5, 'log.takesDamageFrom', { target: enemy, count: num(2), source: ref('RefAsset', 'w1', 'c01020') })
  const defeatPlain = row(6, 'log.defeated', { target: enemy })
  assert.equal(enemyDefeatCause(defeatPlain, [hitBlade, defeatPlain], traits), 'blade')

  // Effect defeat (no prior damage) classifies from the defeat row's own source traits, else 'blunt'.
  const defeatBySpell = row(6, 'log.defeatedBy', { target: enemy, source: ref('RefAsset', 's1', 'c01060') })
  assert.equal(enemyDefeatCause(defeatBySpell, [defeatBySpell], traits), 'spell')
  assert.equal(enemyDefeatCause(defeatPlain, [defeatPlain], traits), 'blunt')

})

test('fx timing: a strike per point of damage, a spell one big one, the defeat its last', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { strikesFor, strikeSpanMs, enemyDefeatTiming, spellHoldExtraMs, damageLandsMs, strikeGapMs, COUNTDOWN_TICK_MS } = await server.ssrLoadModule('/src/arkham/ux/components/fx/fxTiming.ts')

  // The health drops a point a blow; past MAX_STRIKES the last blow counts the rest down; a spell's
  // one hit counts all of it down.
  const blade = damageLandsMs('blade', 3)
  assert.deepEqual(blade.map((ms) => ms - blade[0]), [0, strikeGapMs('blade', 3), 2 * strikeGapMs('blade', 3)])
  const seven = damageLandsMs('blunt', 7)
  assert.equal(seven.length, 7)
  assert.equal(seven[5] - seven[4], COUNTDOWN_TICK_MS)
  const tentacles = damageLandsMs('spell', 3)
  assert.deepEqual(tentacles.map((ms) => ms - tentacles[0]), [0, COUNTDOWN_TICK_MS, 2 * COUNTDOWN_TICK_MS])
  assert.deepEqual(damageLandsMs('firearm', 0), [])

  assert.deepEqual([0, 1, 3, 9].map((n) => strikesFor('blade', n)), [0, 1, 3, 5])
  assert.deepEqual([0, 1, 4].map((n) => strikesFor('spell', n)), [0, 1, 1])
  assert.deepEqual([0, 1, 4].map((n) => strikesFor('explosion', n)), [0, 1, 1])
  assert.equal(enemyDefeatTiming(3, 'explosion', 'faceoff').preShots, 0)
  assert.equal(strikeSpanMs('blunt', 0), 0)
  assert.ok(strikeSpanMs('blade', 3) > strikeSpanMs('blade', 1))

  // N <= 1: the finisher alone; N >= 2: N-1 strikes, then the finisher once they settle.
  const one = enemyDefeatTiming(1, 'blade', 'scene')
  assert.equal(one.preShots, 0)
  assert.equal(one.finisherAtMs, one.strikeAtMs)
  const three = enemyDefeatTiming(3, 'blade', 'scene')
  assert.equal(three.preShots, 2)
  assert.equal(three.finisherAtMs, three.strikeAtMs + strikeSpanMs('blade', 2))
  assert.ok(three.sceneMs > one.sceneMs)
  assert.equal(enemyDefeatTiming(9, 'firearm', 'scene').preShots, 4)
  // A spell's finisher is its whole kill (the tentacles' grip): no strike before it, held until they sink.
  const spell = enemyDefeatTiming(3, 'spell', 'faceoff')
  assert.equal(spell.preShots, 0)
  assert.equal(spell.finisherAtMs, spell.strikeAtMs)
  assert.ok(spell.sceneMs - spell.finisherAtMs >= 3000)
  // On the board one lash at 1 damage, the longer grip from 2: the board holds for them.
  assert.ok(spellHoldExtraMs(2) > spellHoldExtraMs(1) && spellHoldExtraMs(1) > 0)
  // The head-to-head strikes once the attacker's lunge lands, later than the scene's.
  assert.ok(enemyDefeatTiming(2, 'blunt', 'faceoff').strikeAtMs > enemyDefeatTiming(2, 'blunt', 'scene').strikeAtMs)
})

test('log playback: defeatSubject and investigatorDefeatCause classify from state and trauma logs', async (t) => {
  const { defeatSubject, investigatorDefeatCause } = await load(t)
  const ref = (kind, entityId) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode: null, cardId: null, faceDown: false } })
  const row = (seq, key, vars = {}) => ({ seq, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  const game = {
    investigators: {
      roland: { defeated: true, health: 9, sanity: 5, tokens: { Damage: 2, Horror: 5 } },
      daisy: { defeated: true, health: 5, sanity: 9, tokens: { Damage: 5, Horror: 1 } },
      skids: { defeated: true, health: 8, sanity: 6, tokens: { Damage: 8, Horror: 6 } },
      wendy: { defeated: false, health: 7, sanity: 7, tokens: { Damage: 1, Horror: 1 } },
    },
  }
  assert.equal(defeatSubject(row(1, 'log.defeated', { target: ref('RefEnemy', 'e1') }), game), 'enemy')
  assert.equal(defeatSubject(row(2, 'log.defeated', { target: ref('RefAsset', 'a1') }), game), 'asset')
  assert.equal(defeatSubject(row(3, 'log.defeated', { target: ref('RefInvestigator', 'roland') }), game), 'investigator')
  assert.equal(defeatSubject(row(4, 'log.eliminated', { investigator: ref('RefInvestigator', 'roland') }), game), 'investigator')
  assert.equal(defeatSubject(row(5, 'log.eliminated', { investigator: ref('RefInvestigator', 'wendy') }), game), null)

  assert.equal(investigatorDefeatCause('roland', [], game), 'mental')
  assert.equal(investigatorDefeatCause('daisy', [], game), 'physical')
  assert.equal(investigatorDefeatCause('skids', [], game), 'neutral')
  // Trauma log row takes precedence when present.
  assert.equal(investigatorDefeatCause('skids', [row(6, 'log.sufferPhysicalTrauma', { investigator: ref('RefInvestigator', 'skids') })], game), 'physical')
  assert.equal(investigatorDefeatCause('skids', [row(6, 'log.sufferMentalTrauma', { investigator: ref('RefInvestigator', 'skids') })], game), 'mental')
  assert.equal(investigatorDefeatCause('daisy', [row(6, 'log.sufferTraumaBoth', { investigator: ref('RefInvestigator', 'daisy') })], game), 'neutral')
})

test('log playback: a card ref with no entity id is known by its card id, and LogList unpacks', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { logRefId, logRefIds, logPrimaryId } = await server.ssrLoadModule('/src/arkham/logNews.ts')
  const ref = (entityId, cardId, kind = 'RefTreachery') => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode: '01163', cardId, faceDown: false } })
  assert.equal(logRefId(ref(null, 'card-1')), 'card-1')
  assert.equal(logRefId(ref('entity-1', 'card-1')), 'entity-1')
  assert.equal(logRefId(ref(null, null)), null)
  assert.equal(logRefId({ tag: 'LogText', contents: 'x' }), null)
  const targetList = { tag: 'LogList', contents: [ref('roland', null, 'RefInvestigator'), ref('daisy', null, 'RefInvestigator')] }
  assert.deepEqual(logRefIds(targetList), ['roland', 'daisy'])
  assert.equal(logPrimaryId({ enemy: ref('ghoul', null, 'RefEnemy'), target: targetList }), 'roland')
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

test('board highlight: enemy attack and ally hit rows expose attackOf, shotOf, hitOf and clear', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { createBoardHighlightStore } = await server.ssrLoadModule('/src/arkham/composables/useBoardHighlight.ts')
  const s = createBoardHighlightStore()
  s.setPlaying({ ids: ['enemy-1', 'roland'], effect: 'firearm', primary: 'enemy-1', amount: 2, seq: 17 })
  // An enemy is known by its entity id or its card id; the row's seq seeds a blade's cuts.
  assert.equal(s.shotOf('enemy-1', 'card-1'), 2)
  assert.deepEqual(s.attackOf('enemy-1', 'card-1'), { fx: 'firearm', amount: 2, seq: 17 })
  assert.equal(s.shotOf(null, 'enemy-1'), 2)
  // Only the one hit gets the attack FX; the attacker rings.
  assert.equal(s.shotOf('roland'), 0)
  assert.equal(s.attackOf('roland'), null)
  assert.equal(s.isHighlighted('roland'), true)
  assert.equal(s.isPlayingThreat('enemy-1'), false)
  assert.equal(s.isPlayingPrimary('enemy-1'), true)
  s.setPlaying({ ids: ['loc'], effect: 'ring' })
  assert.equal(s.shotOf('enemy-1'), 0)
  assert.equal(s.attackOf('enemy-1'), null)
  // Ally hit exposes damage + horror via hitOf.
  s.setPlaying({ ids: ['roland', 'enemy-1'], effect: 'hit', primary: 'roland', amount: 1, horror: 2 })
  assert.deepEqual(s.hitOf('roland'), { fx: 'hit', damage: 1, horror: 2, tokens: true })
  // An attack before its assignment: the kinds only, no tokens.
  s.setPlaying({ ids: ['roland'], effect: 'hit', primary: 'roland', amount: 1, horror: 2, tokens: false })
  assert.equal(s.hitOf('roland').tokens, false)
  assert.equal(s.hitOf('enemy-1'), null)
  assert.equal(s.shotOf('roland'), 0)
  s.clearPlaying()
  assert.equal(s.hitOf('roland'), null)
  assert.equal(s.shotOf('enemy-1'), 0)
  assert.equal(s.isHighlighted('enemy-1'), false)
})

test('log playback: the rows that only repeat this seat\'s click are found, nothing else', async (t) => {
  const { echoRows, LOG_ECHOES, LOG_PLAY_KINDS } = await load(t)
  for (const key of Object.keys(LOG_ECHOES)) assert.equal(LOG_PLAY_KINDS[key], 'shown', `${key} is not a played row`)
  const ref = (kind, entityId, cardId = null) => ({ tag: 'LogRefPart', contents: { kind, name: '', cardCode: null, cardId, entityId, faceDown: false } })
  const roland = ref('RefInvestigator', 'roland')
  const daisy = ref('RefInvestigator', 'daisy')
  const n = (k) => ({ tag: 'LogNumber', contents: k })
  const row = (seq, key, vars, group = null) => ({ seq, step: 1, body: [{ tag: 'LogI18n', contents: [key, vars] }], group })
  const echoes = (rows, choices = []) => [...echoRows(rows, 'roland', choices)]
  const resource = { kind: 'action', actionCategory: 'resource', highlightIds: [] }

  // The resource action: the attack of opportunity plays, the gain it says back does not --
  // but only with the resource action on screen (else it is upkeep, or a card's).
  const resourceRows = [
    row(1, 'log.enemyAttacks', { enemy: ref('RefEnemy', 'ghoul') }),
    row(2, 'log.takesDamageFrom', { target: roland, count: n(1) }),
    row(3, 'log.gainsResources', { investigator: roland, count: n(1) }),
  ]
  assert.deepEqual(echoes(resourceRows, [resource]), [3])
  assert.deepEqual(echoes(resourceRows), [])
  assert.deepEqual([...echoRows(resourceRows, 'daisy', [resource])], [])
  // Ending the turn with the resource action still on screen: upkeep's gain is news.
  assert.deepEqual(echoes([row(4, 'log.turn', { investigator: daisy }), row(5, 'log.phase.upkeep', {}), row(6, 'log.gainsResources', { investigator: roland, count: n(1) })], [resource]), [])

  // A card played is the player's own by the rules, whatever was on screen; what it did is news.
  const cache = { id: 'cardPlay:cache', role: 'GroupMember' }
  assert.deepEqual(echoes([
    row(7, 'log.gainsResources', { investigator: roland, count: n(3) }, cache),
    row(8, 'log.playsCard', { investigator: roland, card: ref('RefCard', null, 'cache') }, { ...cache, role: 'GroupHeader' }),
  ], [resource]), [8])
  // A move to the place he picked; not one the game made, nor Daisy's Shortcut moving him.
  const toHallway = { kind: 'action', actionCategory: 'move', highlightIds: ['hallway'] }
  const hallway = ref('RefLocation', 'hallway')
  assert.deepEqual(echoes([row(9, 'log.movesTo', { investigator: roland, location: hallway })], [toHallway]), [9])
  assert.deepEqual(echoes([row(9, 'log.movesTo', { investigator: roland, location: hallway })]), [])
  assert.deepEqual(echoes([row(10, 'log.movesTo', { investigator: roland, location: hallway }, { id: 'cardPlay:shortcut', role: 'GroupMember' })], [toHallway]), [])
  // A reaction in a skill test is his click; a forced ability was nobody's.
  const test = { id: 'skillTest:1', role: 'GroupMember' }
  assert.deepEqual(echoes([row(11, 'log.triggersAbility', { investigator: roland, source: ref('RefAsset', 'dog') }, test)]), [11])
  assert.deepEqual(echoes([row(12, 'log.triggersForcedAbility', { investigator: roland, source: ref('RefAsset', 'dog') })]), [])
  // Engaging the enemy he picked, not one that engages him.
  const engage = { kind: 'action', actionCategory: 'engage', highlightIds: ['ghoul'] }
  assert.deepEqual(echoes([row(13, 'log.engages', { enemy: ref('RefEnemy', 'ghoul'), investigator: roland })], [engage]), [13])
  assert.deepEqual(echoes([row(14, 'log.engages', { enemy: ref('RefEnemy', 'rat'), investigator: roland })], [engage]), [])
  // His own press on the encounter deck: the reveal follows. A weakness from his deck, or a
  // card Daisy drew, is news.
  const deck = { kind: 'target', targetRef: { kind: 'scenario', id: 'EncounterDeck' }, highlightIds: [] }
  const ghoul = ref('RefCard', null, 'ghoul-minion')
  assert.deepEqual(echoes([row(15, 'log.drawsEncounter', { investigator: roland, card: ghoul })], [deck]), [15])
  assert.deepEqual(echoes([row(16, 'log.drawsTreachery', { investigator: roland, card: ref('RefCard', null, 'grasping') })], [deck]), [16])
  assert.deepEqual(echoes([row(17, 'log.drawsTreachery', { investigator: roland, card: ref('RefCard', null, 'paranoia') })], [resource]), [])
  assert.deepEqual(echoes([row(18, 'log.drawsEncounter', { investigator: daisy, card: ghoul })], [deck]), [])
})

test('할당 전 재생: a damage assignment asked for the first time, once', async (t) => {
  const { firstAssignments } = await load(t)
  const ask = (n) => ({
    tag: 'QuestionWithSource',
    source: { tag: 'EnemyAttackSource', contents: 'enemy-1' },
    tooltip: null,
    question: {
      tag: 'QuestionLabel',
      label: `Assign ${n} damage and 1 horror`,
      cards: [],
      question: {
        tag: 'ChooseOne',
        choices: [
          { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'DamageToken' } },
          { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'HorrorToken' } },
        ],
      },
    },
  })
  const inv = (assigned) => ({ id: 'inv-1', playerId: 'p1', assignedHealthDamage: assigned, assignedSanityDamage: 0, hand: [] })
  const game = (question, assigned = 0) => ({
    investigators: { 'inv-1': inv(assigned), 'inv-2': { id: 'inv-2', playerId: 'p2', assignedHealthDamage: 0, assignedSanityDamage: 0, hand: [] } },
    assets: {}, enemies: {}, locations: {}, question, enemyAttackTargets: [],
  })
  const first = game({ p1: ask(2) })
  assert.deepEqual(firstAssignments(first, {}), [{ investigatorId: 'inv-1', damage: 2, horror: 1, attackerId: 'enemy-1', fx: 'hit' }])
  // The same question again (another update while it waits): not asked anew.
  assert.deepEqual(firstAssignments(first, first.question), [])
  // The next question of the same assignment: a pick is counted.
  assert.deepEqual(firstAssignments(game({ p1: ask(1) }, 1), first.question), [])
  // No assignment asked: nothing.
  assert.deepEqual(firstAssignments(game({}), first.question), [])
})

test('log playback: one effect on several enemies in one batch is one volley', async (t) => {
  const { damageVolley } = await load(t)
  const ref = (kind, entityId, cardCode = null) => ({ tag: 'LogRefPart', contents: { kind, entityId, cardCode, cardId: null, faceDown: false } })
  const num = (n) => ({ tag: 'LogNumber', contents: n })
  const row = (seq, key, vars = {}, group = 'cardPlay:dyn') => ({ seq, group: { id: group, role: 'GroupMember' }, body: [{ tag: 'LogI18n', contents: [key, vars] }] })
  const dyn = ref('RefAsset', 'a1', 'c08616')
  const hit = (seq, enemy, source = dyn, group) => row(seq, 'log.takesDamageFrom', { target: ref('RefEnemy', enemy), count: num(3), source }, group)
  // Dynamite on the Ghoul Priest and two Ghoul Minions (area-probe3): each kill's defeat and discard between.
  const batch = [hit(16, 'p'), hit(17, 'm1'), row(18, 'log.defeatedBy', { target: ref('RefEnemy', 'm1') }), row(19, 'log.discarded', {}), hit(20, 'm2'), row(21, 'log.defeatedBy', { target: ref('RefEnemy', 'm2') }), row(22, 'log.discarded', {})]
  assert.deepEqual(damageVolley(batch[0], batch).map((r) => r.seq), [16, 17, 20])
  // Another source, another block, another kind of row between, or the same enemy again: the volley ends.
  assert.deepEqual(damageVolley(batch[0], [batch[0], hit(17, 'm1', ref('RefAsset', 'a2', 'c01016'))]).map((r) => r.seq), [16])
  assert.deepEqual(damageVolley(batch[0], [batch[0], hit(17, 'm1', dyn, 'cardPlay:other')]).map((r) => r.seq), [16])
  assert.deepEqual(damageVolley(batch[0], [batch[0], row(17, 'log.gainsResources', {}), hit(18, 'm1')]).map((r) => r.seq), [16])
  assert.deepEqual(damageVolley(batch[0], [batch[0], hit(17, 'p')]).map((r) => r.seq), [16])
  // Damage on one of ours is no volley of enemies.
  const onRoland = row(30, 'log.takesDamageFrom', { target: ref('RefInvestigator', 'r'), count: num(3), source: dyn })
  assert.deepEqual(damageVolley(onRoland, [onRoland, hit(31, 'm1')]).map((r) => r.seq), [30])
})
