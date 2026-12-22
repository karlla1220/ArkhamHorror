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
  const rows = seatMirrorRows(game, 'p-daisy', [], (k) => k, null, 140)
  assert.deepEqual(rows.map((r) => r.title), ['Daisy Walker', 'Wendy Adams'])
  assert.deepEqual(rows.map((r) => r.image), [investigatorPortrait(game, 'c01002', '', 140), investigatorPortrait(game, 'c01005', '', 140)])
})

// The lead splits a group clue cost (Game/Runner.hs: ChoosePaymentAmounts "Clues"): an
// amounts form with no indexed choice. The table still waits on the lead, and the other
// seats' mirror lists each investigator who can pay, with the range.
test('a group clue payment mirrors one row per payer and counts as asked', async t => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {} }
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { seatMirrorRows } = await server.ssrLoadModule('/src/arkham/seatWaiting.ts')
  const { interpretGameChoices } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')

  const inv = (id, playerId, title) => ({ id, playerId, cardCode: id, name: { title }, form: { tag: 'RegularForm' } })
  const game = {
    investigators: {
      c01002: inv('c01002', 'p-daisy', 'Daisy Walker'),
      c01005: inv('c01005', 'p-wendy', 'Wendy Adams'),
    },
    otherInvestigators: {},
    leadInvestigatorId: 'c01002',
    activePlayerId: 'p-daisy',
    question: {
      'p-daisy': {
        tag: 'ChoosePaymentAmounts',
        label: 'Clues',
        paymentAmountTargetValue: { tag: 'TotalAmountTarget', contents: 3 },
        paymentAmountChoices: [
          { choiceId: 'a', investigatorId: 'c01002', minBound: 0, maxBound: 2, title: 'Daisy Walker' },
          { choiceId: 'b', investigatorId: 'c01005', minBound: 0, maxBound: 2, title: 'Wendy Adams' },
        ],
      },
    },
  }
  setActivePinia(createPinia())
  const rows = seatMirrorRows(game, 'p-daisy', [], (k) => k, null, 140)
  assert.deepEqual(rows.map((r) => r.title), ['Daisy Walker · Clues · 0–2', 'Wendy Adams · Clues · 0–2'])
  assert.deepEqual(rows.map((r) => r.ids), [['c01002'], ['c01005']])
  const seat = interpretGameChoices(game, 'p-wendy').seatQuestions.find((s) => s.playerId === 'p-daisy')
  assert.ok(seat && seat.choiceCount > 0)
})

// Corpus 64 / 79: the mirror read the engine's SkillCombat and ChaosTokenGroupChoice raw.
test('a skill pick and a chaos token pick mirror in words, not engine tags', async t => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {} }
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { seatMirrorRows } = await server.ssrLoadModule('/src/arkham/seatWaiting.ts')
  const game = {
    investigators: { c01001: { id: 'c01001', playerId: 'p1', cardCode: 'c01001', name: { title: 'Roland Banks' }, form: { tag: 'RegularForm' } } },
    otherInvestigators: {},
    question: {
      p1: {
        tag: 'ChooseOne',
        choices: [
          { tag: 'SkillLabel', skillType: 'SkillCombat', messages: [] },
          { tag: 'ChaosTokenGroupChoice', investigatorId: 'c01001', step: { tag: 'Choose', tokenStrategy: 'CancelChoice', amount: 1, steps: [], tokenGroups: [] } },
          { tag: 'ChaosTokenGroupChoice', investigatorId: 'c01001', step: { tag: 'ChooseMatchChoice', steps: [], tokenGroups: [] } },
        ],
      },
    },
  }
  setActivePinia(createPinia())
  const rows = seatMirrorRows(game, 'p1', [], (k) => `«${k}»`, null, 140)
  assert.deepEqual(rows.map((r) => r.title), ['«gameUi.use» · «log.icon.combat»', '«gameUi.chooseTokensToCancel»', '«gameUi.choose»'])
})
