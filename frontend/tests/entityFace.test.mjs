import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { createServer } from 'vite'

// Which face a card shows is read from the state alone (entityFace), and its name, text and
// art follow that face. The Stranger 2b (c03047b, Curtain Call) is the case that found it: an
// act out of play whose effect asks for damage and a skill test, named and drawn by its back.
test('entityFace: each row of the rule, and what follows it', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  const { entityFace, cardOnFace } = await server.ssrLoadModule('/src/arkham/interpreter/entityFace.ts')
  const cd = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')

  const card = (id, cardCode) => ({ tag: 'EncounterCard', contents: { id, cardCode, isFlipped: false } })
  const game = {
    locations: { L1: { revealed: false, cardId: 'cardL1' }, L2: { revealed: true, cardId: 'cardL2' } },
    acts: { c01108: { sequence: { number: 1, side: 'A' } }, c01109: { sequence: { number: 2, side: 'B' } } },
    agendas: { c01105: { flipped: false, sequence: { step: 1, side: 'A' } } },
    enemies: { E1: { flipped: true }, E2: { flipped: false } },
    assets: { A1: { flipped: true } },
    stories: { S1: { flipped: true } },
    scenario: {
      id: 'c01104', difficulty: 'Hard', useHardExpertReference: false,
      completedActStack: { 1: [card('cardAct2', 'c03047b')] },
      completedAgendaStack: { 1: [card('cardAgenda1', 'c01105')] },
    },
  }
  const face = (kind, id, code = null) => entityFace(game, kind, id, code)
  assert.equal(face('location', 'L1'), 'back', 'unrevealed location')
  assert.equal(face('location', 'L2'), 'front', 'revealed location')
  assert.equal(face('act', 'c01108', 'c01108'), 'front', 'act in play, side a')
  assert.equal(face('act', 'c01109', 'c01109'), 'back', 'act in play, side b')
  assert.equal(face('act', 'c03047b', 'c03047b'), 'back', 'act in a completed stack')
  assert.equal(face('act', 'c01110', 'c01110'), 'front', 'act neither in play nor completed')
  assert.equal(face('agenda', 'c01105', 'c01105'), 'front', 'agenda in play reads its own side, not the stack')
  assert.equal(face('enemy', 'E1'), 'back')
  assert.equal(face('enemy', 'E2'), 'front')
  assert.equal(face('asset', 'A1'), 'back')
  assert.equal(face('story', 'S1'), 'back')
  assert.equal(face('scenario', 'c01104', 'c01104'), 'back', 'hard: the hard/expert reference side')
  assert.equal(face('treachery', 'T1'), 'front')

  // The Stranger 2b: its name, text and art all come from its back.
  const db = {
    dbCardsIndex: new Map([
      ['03047b', { code: '03047b', name: '이방인', back_name: '길은 내 것이다', text: '<b>목표</b> - 진행합니다.', back_text: '“<b>강제</b> - 나간 후: 테스트.”' }],
    ]),
  }
  const ref = { kind: 'act', id: 'c03047b', cardCode: 'c03047b', isGhost: true, face: 'back' }
  assert.equal(cd.resolveEntityDisplayName(game, db, ref, (k) => k), '길은 내 것이다')
  assert.equal(cd.resolveEntityArtId(game, ref), '03047bb', 'its back, not 03047b (its front)')
  const desc = cd.formatChoiceDescriptionHtml({ sourceRef: ref, message: { tag: 'Label' }, ability: null }, (k) => k, db)
  assert.equal(cd.forcedParagraphsHtml(desc, ['강제', 'Forced']), '나간 후: 테스트.')
  assert.equal(cd.resolveEntityDisplayName(game, db, { ...ref, face: 'front' }, (k) => k), '이방인')

  // The skill test draws physical cards by the same rule: a completed act on its back, an
  // unrevealed location as the board draws it, anything else untouched.
  // A story coded by its back has its front's record: named by the back.
  const story = { code: '88024', name: '앞면', back_name: '소포 배달' }
  assert.equal(cd.lookupCardName({ dbCardsIndex: new Map([['88024', story], ['88024b', story]]) }, 'c88024b'), '소포 배달')
  assert.equal(cardOnFace(game, card('cardAct2', 'c03047b')).contents.cardCode, 'c03047bb')
  assert.equal(cardOnFace(game, card('cardL1', 'c03052')).contents.cardCode, 'c03052b')
  assert.equal(cardOnFace(game, card('cardL2', 'c03049')).contents.cardCode, 'c03049')
})
