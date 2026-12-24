import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('cardState reads what is on a card in play', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { cardState, meterText } = await server.ssrLoadModule('/src/arkham/cardState.ts')

  const fixed = (n) => ({ tag: 'Fixed', contents: n })
  const modifier = (type) => ({ type, source: { tag: 'GameSource' }, card: null })
  const game = {
    cards: {},
    assets: {
      cop: {
        cardCode: 'c01018', tokens: { Damage: 1, Secret: 2 }, modifiedHealth: 3, printedHealth: 2, health: 2, modifiedSanity: 2, printedSanity: 2, sanity: 2,
        assignedHealthDamage: 1, assignedHealthHeal: 0, assignedSanityDamage: 0, assignedSanityHeal: 0, exhausted: true, sealedChaosTokens: [{ id: 't', face: 'Skull' }],
        modifiers: [modifier({ tag: 'HealthModifier', contents: 1 }), modifier({ tag: 'CannotBeAttacked' })],
      },
    },
    enemies: {
      priest: {
        cardCode: 'c01116', tokens: { Damage: 4, Doom: 1 }, assignedDamage: 2, modifiedHealth: 15, printedHealth: 15, fight: fixed(4), evade: fixed(4), health: fixed(5),
        modifiedFight: 5, printedFight: 4, modifiedEvade: 4, printedEvade: 4, treacheries: ['cuffs'], modifiers: [],
      },
    },
    treacheries: {
      cuffs: { cardCode: 'c01000', placement: { tag: 'AttachedToEnemy' }, tokens: {} },
      fog: { cardCode: 'c01168', placement: { tag: 'AttachedToLocation' }, tokens: {} },
      passing: { cardCode: 'c01169', placement: { tag: 'AtLocation' }, tokens: {} },
    },
    locations: {
      study: { cardCode: 'c01111', revealed: true, enemyLocation: false, tokens: { Clue: 8, Resource: 1 }, modifiedShroud: 6, printedShroud: 2, treacheries: ['fog', 'passing'], modifiers: [], placedChaosTokens: [], floodLevel: 'Unflooded' },
      dark: { cardCode: 'c01112', revealed: false, enemyLocation: false, tokens: { Clue: 1 }, modifiedShroud: null, printedShroud: null, treacheries: [], modifiers: [], placedChaosTokens: [] },
    },
  }

  const cop = cardState(game, 'cop')
  assert.deepEqual(cop.health, { left: 1, max: 3, taken: 2, changed: true }, 'damage being assigned counts, as on the board')
  assert.deepEqual(cop.sanity, { left: 2, max: 2, taken: 0, changed: false })
  assert.deepEqual([false, true].map((taken) => meterText(cop.health, taken)), ['1/3', '2/3'], 'what is left, or what it took')
  assert.equal(meterText({ left: 0, max: null, taken: 2, changed: false }, false), '2', 'no limit: only what is on it')
  assert.deepEqual(cop.tokens, [['Secret', 2]])
  assert.equal(cop.exhausted, true)
  assert.equal(cop.sealed.length, 1)
  assert.deepEqual(cop.modifiers.map((m) => m.type.tag), ['CannotBeAttacked'], 'what a number tells is not told twice')

  const priest = cardState(game, 'priest')
  assert.equal(priest.health.left, 11, 'as the map: damage still to land is not taken off')
  assert.deepEqual(priest.stats.map((r) => [r.key, r.modified]), [['fight', 5]])
  assert.deepEqual(priest.attached, [{ id: 'cuffs', code: 'c01000' }])

  const study = cardState(game, 'study')
  assert.deepEqual(study.place, { shroud: 6, clues: 8 })
  assert.deepEqual(study.tokens, [['Resource', 1]], 'its clues are told by `place`')
  assert.deepEqual(study.stats, [])
  assert.deepEqual(study.attached.map((a) => a.id), ['fog'], 'a card merely standing there is not on it')

  const dark = cardState(game, 'dark')
  assert.equal(dark.place, null, 'an unrevealed place prints no values to replace')
  assert.deepEqual(dark.tokens, [['Clue', 1]])

  assert.equal(cardState(game, 'nothing'), null)
})
