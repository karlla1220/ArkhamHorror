import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'

// portraitImage reads the art-language preference.
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} }

const root = fileURLToPath(new URL('..', import.meta.url))
const viteServer = (t) => {
  const server = createServer({ root, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(async () => (await server).close())
  return server
}

test('an update that went back to an earlier step of the scenario is an undo', async t => {
  const server = await viteServer(t)
  const { updateStep, wentBack } = await server.ssrLoadModule('/src/arkham/types/Game.ts')
  // The wire payload, before decoding: the step counter and the scenario it counts in.
  const at = (steps, scenario = 'c01104') => updateStep({ scenarioSteps: steps, mode: { That: { id: scenario } } })

  assert.deepEqual(at(86), { scenario: 'c01104', steps: 86 })
  // An undo from round 7 back to before the agenda advanced.
  assert.equal(wentBack(at(86), at(80)), true)
  // Play moving on, or a redo.
  assert.equal(wentBack(at(80), at(81)), false)
  assert.equal(wentBack(at(86), at(86)), false)
  // StartScenario sets the counter back to 0 for the next scenario: not an undo.
  assert.equal(wentBack(at(120, 'c01104'), at(1, 'c01120')), false)
  // Nothing known yet, or a payload without a counter.
  assert.equal(wentBack(null, at(1)), false)
  assert.equal(updateStep({}), null)
})

test('behind a reveal or an answer in flight the table-status hub still has this seat choosing', async t => {
  const server = await viteServer(t)
  const { default: TurnIndicator } = await server.ssrLoadModule('/src/arkham/ux/components/TurnIndicator.vue')
  const { useDbCardStore } = await server.ssrLoadModule('/src/stores/dbCards.ts')
  const { provideActionHub, provideTableStatus } = await server.ssrLoadModule('/src/arkham/composables/useActionHub.ts')

  const investigator = (id, playerId, title) => ({
    id, playerId, cardCode: id, name: { title }, remainingActions: 3, modifiers: [], tokens: {}, hand: [], assets: [], events: [], skills: [], treacheries: [], engagedEnemies: [],
  })
  const roland = 'player-roland'
  // Round 7 begins: Roland chooses who takes a turn; Wendy, who drew last, is the active investigator.
  const choosePlayer = {
    tag: 'QuestionLabel', label: '$label.choosePlayerToTakeTurn', labelCards: [],
    question: { tag: 'ChooseOne', choices: ['c01001', 'c01005'].map((investigatorId) => ({ tag: 'PortraitLabel', investigatorId, messages: [] })) },
  }
  const game = {
    id: 'g', phase: 'InvestigationPhase', scenarioSteps: 86, activeInvestigatorId: 'c01005', activePlayerId: roland, leadInvestigatorId: 'c01001',
    playerOrder: ['c01001', 'c01005'], investigators: { c01001: investigator('c01001', roland, 'Roland Banks'), c01005: investigator('c01005', 'player-wendy', 'Wendy Adams') },
    enemies: {}, assets: {}, locations: {}, acts: {}, agendas: {}, treacheries: {}, events: {}, skills: {}, stories: {}, cards: {}, modifiers: [], focusedCards: [], foundCards: {},
    // Behind Wendy's reveal Roland's own question is off the board (questionsBehindReveal).
    question: {},
  }

  let status = null
  const render = async (backend) => {
    const app = createSSRApp(defineComponent({
      setup() {
        // As Scenario.vue does: the board's hub, built from the game with the question off it,
        // and the table-status hub, read off the question map the backend last sent.
        const board = provideActionHub(() => game, () => roland)
        status = provideTableStatus(() => game, () => roland, () => backend, board.hub)
        return () => h(TurnIndicator, { game, playerId: roland })
      },
    }))
    const pinia = createPinia()
    app.use(pinia)
    useDbCardStore(pinia).loaded = true
    const hud = JSON.parse(readFileSync(`${root}/src/locales/en/gameBoard/hud.json`, 'utf8'))
    app.use(createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: { hud, label: { choosePlayerToTakeTurn: 'Choose a player to take a turn' } } } }))
    return renderToString(app)
  }

  const shown = await render({ [roland]: choosePlayer })
  // The table-status hub still has Roland choosing; the board's question stays empty.
  const rolandSeat = status.value.seatQuestions.find((s) => s.playerId === roland)
  assert.ok(rolandSeat && rolandSeat.choiceCount > 0 && rolandSeat.isCurrentPlayer)
  assert.match(shown, /turn-indicator--mine/)
  assert.doesNotMatch(shown, /Wendy/)
  // The backend's question is the board's (nothing held back): whose turn it is, as before.
  assert.match(await render(game.question), /Wendy/)
  assert.equal(status.value.seatQuestions.length, 0)
})

test('an open reveal says a question waits behind it only when this seat has one', async t => {
  const server = await viteServer(t)
  const { questionBehindReveal } = await server.ssrLoadModule('/src/arkham/composables/useActionHub.ts')
  const investigator = (id, playerId, title) => ({
    id, playerId, cardCode: id, name: { title }, remainingActions: 3, modifiers: [], tokens: {}, hand: [], assets: [], events: [], skills: [], treacheries: [], engagedEnemies: [],
  })
  const roland = 'player-roland'
  const daisy = 'player-daisy'
  const choose = {
    tag: 'QuestionLabel', label: '$label.choosePlayerToTakeTurn', labelCards: [],
    question: { tag: 'ChooseOne', choices: ['c01001', 'c01002'].map((investigatorId) => ({ tag: 'PortraitLabel', investigatorId, messages: [] })) },
  }
  const game = {
    id: 'g', phase: 'InvestigationPhase', scenarioSteps: 1, activeInvestigatorId: 'c01001', activePlayerId: roland, leadInvestigatorId: 'c01001',
    playerOrder: ['c01001', 'c01002'], investigators: { c01001: investigator('c01001', roland, 'Roland Banks'), c01002: investigator('c01002', daisy, 'Daisy Walker') },
    enemies: {}, assets: {}, locations: {}, acts: {}, agendas: {}, treacheries: {}, events: {}, skills: {}, stories: {}, cards: {}, modifiers: [], focusedCards: [], foundCards: {},
    // The board's question, blanked behind the reveal.
    question: {},
  }
  // Daisy's commit window waits behind the reveal she left open.
  assert.equal(questionBehindReveal(game, { [daisy]: choose }, daisy, false), true)
  // Only Roland is asked: nothing waits behind Daisy's reveal.
  assert.equal(questionBehindReveal(game, { [roland]: choose }, daisy, false), false)
  assert.equal(questionBehindReveal(game, {}, daisy, false), false)
  assert.equal(questionBehindReveal(game, null, daisy, false), false)
  // Solo answers every seat.
  assert.equal(questionBehindReveal(game, { [roland]: choose }, daisy, true), true)
})
