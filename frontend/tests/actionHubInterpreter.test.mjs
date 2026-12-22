import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map()
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  }
}

const PLAYER_1 = 'player-1'
const PLAYER_2 = 'player-2'

function makeBaseGame(overrides = {}) {
  return {
    id: 'game-1',
    name: 'Test Game',
    phase: 'InvestigationPhase',
    phaseStep: { tag: 'InvestigationPhaseStep', contents: 'InvestigatorTakesActionStep' },
    scenarioSteps: 10,
    activeInvestigatorId: 'inv-1',
    activePlayerId: PLAYER_1,
    leadInvestigatorId: 'inv-1',
    playerOrder: ['inv-1', 'inv-2'],
    playerCount: 2,
    inSetup: false,
    inAction: false,
    investigators: {
      'inv-1': {
        id: 'inv-1',
        playerId: PLAYER_1,
        cardId: 'card-inv-1',
        cardCode: 'c01001',
        location: 'loc-1',
        hand: [
          { tag: 'PlayerCard', contents: { id: 'hand-card-1', cardCode: 'c01020' } },
          { tag: 'PlayerCard', contents: { id: 'hand-card-2', cardCode: 'c01088' } },
        ],
      },
      'inv-2': {
        id: 'inv-2',
        playerId: PLAYER_2,
        cardId: 'card-inv-2',
        cardCode: 'c01002',
        location: 'loc-1',
        hand: [
          { tag: 'PlayerCard', contents: { id: 'hand-card-3', cardCode: 'c01039' } },
        ],
      },
    },
    otherInvestigators: {},
    locations: {
      'loc-1': { id: 'loc-1', cardId: 'card-loc-1', cardCode: 'c01111', enemies: ['enemy-unengaged'] },
      'loc-2': { id: 'loc-2', cardId: 'card-loc-2', cardCode: 'c01112', enemies: [] },
    },
    enemies: {
      'enemy-unengaged': {
        id: 'enemy-unengaged',
        cardId: 'card-enemy-1',
        cardCode: 'c01159',
        placement: { tag: 'AtLocation', contents: 'loc-1' },
        engagedInvestigators: [],
      },
      'enemy-on-teammate': {
        id: 'enemy-on-teammate',
        cardId: 'card-enemy-2',
        cardCode: 'c01160',
        placement: { tag: 'InThreatArea', contents: 'inv-2' },
        engagedInvestigators: ['inv-2'],
      },
    },
    assets: {
      'asset-bat': {
        id: 'asset-bat',
        cardId: 'card-asset-1',
        cardCode: 'c01074',
        controller: 'inv-1',
        owner: 'inv-1',
        placement: { tag: 'InPlayArea', contents: 'inv-1' },
      },
    },
    events: {},
    skills: {},
    treacheries: {},
    acts: {
      'act-1': { id: 'act-1', cardId: 'card-act-1', cardCode: 'c01108', sequence: { number: 1, side: 'A' } },
    },
    agendas: {},
    stories: {},
    scarletKeys: {},
    concealed: {},
    cards: {},
    focusedCards: [],
    foundCards: {},
    focusedChaosTokens: [],
    skillTest: null,
    skillTestResults: null,
    activeCard: null,
    scenario: { id: 'c01104' },
    question: {},
    ...overrides,
  }
}

test('ActionHub backend protocol interpreter satisfies Choice Conservation Law across protocol variants', async (t) => {
  const server = await createServer({
    root: resolve('.'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  })
  t.after(() => server.close())

  const {
    buildScenarioSymbolTokenReference,
    findAgendaActAdvance,
    interpretGameChoices,
    choicesOf,
    reactionStackOf,
    isGenericChoiceModalQuestion,
    isTargetPromptHandledByHud,
    targetsOnMap,
    questionScreen,
    parseScenarioReferenceLines,
    questionConcernsSkillTest,
    resultsLeft,
    resultSource,
    resolvePromptHeader,
    unwrapQuestion,
    mutedCardCodes,
    mutedSkip,
    answerFirstKey,
    cardPlace,
    faceUp,
    resolveTargetEntity,
  } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')
  const dock = (vm, category) => choicesOf(vm, 'action').filter((c) => c.actionCategory === category)
  const { choiceForm, resolveEntityOverlayImageId, resolveEntityThumbnailUrl } =
    await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')

  await t.test('classifies a full action window without losing a single choice', () => {
    const choices = [
      // 0: Draw
      { tag: 'ComponentLabel', component: { tag: 'InvestigatorDeckComponent', investigatorId: 'inv-1' } },
      // 1: Resource
      { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'ResourceToken' } },
      // 2: Move to loc-2
      { tag: 'TargetLabel', target: { tag: 'LocationTarget', contents: 'loc-2' } },
      // 3: Basic Investigate on loc-1
      {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [],
        ability: {
          type: { tag: 'ActionAbility', actions: { tag: 'SingleAction', contents: 'Investigate' }, skillTypes: null, cost: { tag: 'ActionCost', contents: 1 } },
          source: { sourceTag: 'OtherSource', tag: 'LocationSource', contents: 'loc-1' },
          cardCode: 'c01111',
          tooltip: 'Investigate',
          displayAs: null,
          index: 101,
          target: null,
          basic: true,
        },
      },
      // 4: Weapon Fight on asset-bat
      {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [],
        ability: {
          type: { tag: 'ActionAbility', actions: { tag: 'SingleAction', contents: 'Fight' }, skillTypes: null, cost: { tag: 'ActionCost', contents: 1 } },
          source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-bat' },
          cardCode: 'c01074',
          tooltip: 'Fight with Baseball Bat',
          displayAs: null,
          index: 1,
          target: { tag: 'EnemyTarget', contents: 'enemy-on-teammate' },
          basic: false,
        },
      },
      // 5: Basic FightLabel on teammate-engaged enemy
      { tag: 'FightLabel', enemyId: 'enemy-on-teammate' },
      // 6: EngageLabel on teammate-engaged enemy
      { tag: 'EngageLabel', enemyId: 'enemy-on-teammate' },
      // 7: EvadeLabel on unengaged enemy
      { tag: 'EvadeLabel', enemyId: 'enemy-unengaged' },
      // 8: Play card in hand
      { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'hand-card-1' } },
      // 9: Fast ability on asset
      {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [],
        ability: {
          type: { tag: 'FastAbility', cost: { tag: 'Free' } },
          source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-bat' },
          cardCode: 'c01074',
          tooltip: 'Fast trigger',
          displayAs: null,
          index: 2,
          target: null,
          basic: false,
        },
      },
      // 10: Objective on Act
      {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [],
        ability: {
          type: { tag: 'Objective', abilityType: { tag: 'FastAbility', cost: { tag: 'Free' } } },
          source: { sourceTag: 'OtherSource', tag: 'ActSource', contents: 'act-1' },
          cardCode: 'c01108',
          tooltip: 'Advance Act',
          displayAs: null,
          index: 1,
          target: null,
          basic: false,
        },
      },
      // 11: Custom homebrew action ability
      {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [],
        ability: {
          type: { tag: 'ActionAbility', actions: { tag: 'SingleAction', contents: 'HomebrewRitual' }, skillTypes: null, cost: { tag: 'ActionCost', contents: 1 } },
          source: { sourceTag: 'OtherSource', tag: 'ScenarioSource', contents: 'c01104' },
          cardCode: null,
          tooltip: 'Perform ritual',
          displayAs: null,
          index: 3,
          target: null,
          basic: false,
        },
      },
      // 12: End turn
      { tag: 'EndTurnButton', investigatorId: 'inv-1' },
    ]

    const game = makeBaseGame({
      question: {
        [PLAYER_1]: { tag: 'ChooseOne', isPlayerWindow: true, choices },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.surface, 'actions')
    assert.equal(vm.conservation.conserved, true)
    assert.equal(vm.conservation.interpretedCount, choices.length)
    assert.deepEqual(vm.conservation.missingIndices, [])

    assert.deepEqual(dock(vm, 'draw').map((c) => c.index), [0])
    assert.deepEqual(dock(vm, 'resource').map((c) => c.index), [1])
    // The HUD's resource chip finds this by its token type.
    assert.equal(vm.allChoices[1].tokenType, 'ResourceToken')
    assert.equal(vm.allChoices[0].tokenType, null)
    assert.deepEqual(dock(vm, 'move').map((c) => c.index), [2])
    assert.deepEqual(dock(vm, 'investigate').map((c) => c.index), [3])
    assert.deepEqual(dock(vm, 'fight').map((c) => c.index), [4, 5])
    assert.deepEqual(dock(vm, 'engage').map((c) => c.index), [6])
    assert.deepEqual(dock(vm, 'evade').map((c) => c.index), [7])
    assert.deepEqual(dock(vm, 'playCard').map((c) => c.index), [8])
    assert.equal(vm.allChoices[8].kind, 'action')
    assert.deepEqual(reactionStackOf(vm).fasts.map((c) => c.index), [9])
    assert.deepEqual(reactionStackOf(vm).objectives.map((c) => c.index), [10])
    assert.deepEqual(dock(vm, 'cardAbility').map((c) => c.index), [11])
    assert.equal(dock(vm, 'endTurn')[0]?.index, 12)

    // Verify teammate-engaged enemy resolution preserves engagedInvestigatorIds & locationId
    const engageChoice = dock(vm, 'engage')[0]
    assert.equal(engageChoice.targetRef?.kind, 'enemy')
    assert.deepEqual(engageChoice.targetRef?.engagedInvestigatorIds, ['inv-2'])
    assert.equal(engageChoice.targetRef?.locationId, 'loc-1')
  })

  await t.test('a window of nothing but muted cards is passed with its skip; anything else is asked', () => {
    const play = { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'hand-card-2' } } // c01088, a fast play
    const reaction = {
      tag: 'AbilityLabel',
      investigatorId: 'inv-1',
      windows: [],
      ability: {
        type: { tag: 'ReactionAbility', cost: { tag: 'Free' } },
        source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-dog' },
        cardCode: 'c01021',
        tooltip: null,
        displayAs: null,
        index: 1,
        target: null,
        basic: false,
      },
    }
    const forced = { ...reaction, ability: { ...reaction.ability, type: { tag: 'ForcedAbility', window: null } } }
    const skip = { tag: 'SkipTriggersButton', investigatorId: 'inv-1' }
    const muted = (codes) => ({ 'inv-1': { ...makeBaseGame().investigators['inv-1'], settings: {
      globalSettings: { ignoreUnrelatedSkillTestTriggers: false },
      perCardSettings: Object.fromEntries(codes.map((c) => [c, { cardIgnoreUnrelatedSkillTestTriggers: false, cardOptions: { uiMuted: true } }])),
    } } })
    const at = (choices, codes) => {
      const base = makeBaseGame()
      const game = makeBaseGame({
        investigators: { ...base.investigators, ...muted(codes) },
        assets: { 'asset-dog': { id: 'asset-dog', cardId: 'card-dog', cardCode: 'c01021', controller: 'inv-1', placement: { tag: 'InPlayArea', contents: 'inv-1' } } },
        question: { [PLAYER_1]: { tag: 'ChooseOne', isWindow: true, choices } },
      })
      return mutedSkip(interpretGameChoices(game, PLAYER_1), mutedCardCodes(game, PLAYER_1))?.index ?? null
    }
    assert.equal(at([play, skip], ['c01088']), 1, 'a muted hand card: passed')
    assert.equal(at([play, reaction, skip], ['c01088', 'c01021']), 2, 'every card muted: passed')
    assert.equal(at([play, reaction, skip], ['c01088']), null, 'one card still asks')
    assert.equal(at([play, skip], []), null, 'nothing muted')
    assert.equal(at([forced, skip], ['c01021']), null, 'a forced ability is never muted')
    assert.equal(at([play], ['c01088']), null, 'no skip to send')

    // The dock's list: muted cards leave an action window's list (no skip); a skip window keeps them.
    const stackAt = (choices, codes) => {
      const base = makeBaseGame()
      const game = makeBaseGame({
        investigators: { ...base.investigators, ...muted(codes) },
        assets: { 'asset-dog': { id: 'asset-dog', cardId: 'card-dog', cardCode: 'c01021', controller: 'inv-1', placement: { tag: 'InPlayArea', contents: 'inv-1' } } },
        question: { [PLAYER_1]: { tag: 'ChooseOne', isWindow: true, choices } },
      })
      const s = reactionStackOf(interpretGameChoices(game, PLAYER_1), mutedCardCodes(game, PLAYER_1))
      return s.reactions.length + s.fasts.length
    }
    assert.equal(stackAt([play, reaction], ['c01021']), 1, 'action window: the muted card is left out')
    assert.equal(stackAt([play, reaction], []), 2, 'action window, nothing muted')
    assert.equal(stackAt([play, reaction, skip], ['c01021']), 2, 'skip window: listed (passing is mutedSkip\'s)')
  })

  await t.test('a question of only forced abilities is the centre modal, one or several', () => {
    const forced = (index, contents) => ({
      tag: 'AbilityLabel',
      investigatorId: 'inv-1',
      windows: [],
      ability: {
        type: { tag: 'ForcedAbility', window: null },
        source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents },
        cardCode: 'c01074',
        tooltip: null,
        displayAs: null,
        index,
        target: null,
        basic: false,
      },
    })
    for (const choices of [[forced(1, 'a-1')], [forced(1, 'a-1'), forced(1, 'a-2')]]) {
      const game = makeBaseGame({ question: { [PLAYER_1]: { tag: 'ChooseOne', isWindow: true, choices } } })
      assert.equal(interpretGameChoices(game, PLAYER_1).surface, 'forcedTriggers')
    }
  })

  await t.test('routes reaction windows, ghost forced abilities, fast hand events, and SkipTriggers to ReactionStack', () => {
    const choices = [
      // 0: Ghost forced ability (event left play, #5743)
      {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [{ windowType: { tag: 'EnemySpawns', contents: 'enemy-unengaged' } }],
        ability: {
          type: { tag: 'ForcedAbility' },
          source: { sourceTag: 'OtherSource', tag: 'EventSource', contents: 'discarded-event-99' },
          cardCode: 'c05123',
          tooltip: 'Caught in the Crossfire',
          displayAs: null,
          index: 1,
          target: null,
          basic: false,
        },
      },
      // 1: Reaction ability
      {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [{ windowType: { tag: 'EnemySpawns', contents: 'enemy-unengaged' } }],
        ability: {
          type: { tag: 'ReactionAbility', cost: { tag: 'Free' } },
          source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-bat' },
          cardCode: 'c01074',
          tooltip: 'React to spawn',
          displayAs: null,
          index: 2,
          target: null,
          basic: false,
        },
      },
      // 2: Fast event in hand during reaction window
      { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'hand-card-2' } },
      // 3: Skip triggers
      { tag: 'SkipTriggersButton', investigatorId: 'inv-1' },
    ]

    const game = makeBaseGame({
      question: {
        [PLAYER_1]: { tag: 'ChooseOne', isWindow: true, choices },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.surface, 'triggers')
    assert.equal(answerFirstKey(vm), 'hud.answerFirst.reaction')
    assert.equal(answerFirstKey(interpretGameChoices(makeBaseGame({ question: {} }), PLAYER_1)), null, 'nothing asked: nothing to answer first')
    assert.equal(vm.conservation.conserved, true)
    assert.deepEqual(reactionStackOf(vm).forced.map((c) => c.index), [0])
    assert.equal(reactionStackOf(vm).forced[0].sourceRef?.isGhost, true)
    assert.equal(reactionStackOf(vm).forced[0].sourceRef?.cardCode, 'c05123')
    assert.deepEqual(reactionStackOf(vm).reactions.map((c) => c.index), [1])
    assert.deepEqual(reactionStackOf(vm).fasts.map((c) => c.index), [2])
    assert.equal(vm.allChoices[2].kind, 'trigger')
    assert.equal(vm.allChoices[3].kind, 'skip')
    assert.equal(reactionStackOf(vm).skipChoice?.index, 3)
    assert.deepEqual(reactionStackOf(vm).windowTags, ['EnemySpawns'])
  })

  await t.test('exposes multi-investigator TargetLabel prompts as targetPrompt chips (#6085) and routes unknown targets to fallback', () => {
    const choices = [
      { tag: 'TargetLabel', target: { tag: 'InvestigatorTarget', contents: 'inv-1' } },
      { tag: 'TargetLabel', target: { tag: 'InvestigatorTarget', contents: 'inv-2' } },
      { tag: 'TargetLabel', target: { tag: 'BrandNewFutureTarget', contents: 'mystery-1' } },
    ]
    const game = makeBaseGame({
      question: {
        [PLAYER_1]: { tag: 'ChooseOne', choices },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.conservation.conserved, true)
    assert.deepEqual(choicesOf(vm, 'target').map((c) => c.index), [0, 1])
    assert.deepEqual(choicesOf(vm, 'fallback').map((c) => c.index), [2])
    assert.equal(choicesOf(vm, 'fallback')[0].isFallback, true)
  })

  await t.test('detects damage/horror assignment wrapped in QuestionWithSource + QuestionLabel', () => {
    const game = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'QuestionWithSource',
          source: { sourceTag: 'OtherSource', tag: 'EnemySource', contents: 'enemy-unengaged' },
          tooltip: null,
          question: {
            tag: 'QuestionLabel',
            label: 'Assign 2 damage and 1 horror',
            cards: [],
            question: {
              tag: 'ChooseOne',
              choices: [
                { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'DamageToken' } },
                { tag: 'ComponentLabel', component: { tag: 'AssetComponent', assetId: 'asset-bat', tokenType: 'DamageToken' } },
                { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'HorrorToken' } },
                { tag: 'Done', label: 'Confirm' },
                { tag: 'AuxiliaryComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'HorrorToken' } },
              ],
            },
          },
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.surface, 'damageAssignment')
    assert.equal(vm.conservation.conserved, true)
    assert.equal(vm.promptSourceRef?.kind, 'enemy')
    assert.equal(vm.promptSourceRef?.id, 'enemy-unengaged')
    // Without a named source, the enemy whose attack is being resolved is the prompt's source.
    const unsourced = { ...game, question: { [PLAYER_1]: game.question[PLAYER_1].question }, enemyAttackTargets: [{ enemy: 'enemy-unengaged', target: { tag: 'InvestigatorTarget', contents: 'inv-1' } }] }
    assert.equal(interpretGameChoices(unsourced, PLAYER_1).promptSourceRef?.id, 'enemy-unengaged')
    assert.equal(vm.damageAssignment?.damage, 2)
    assert.equal(vm.damageAssignment?.horror, 1)
    assert.deepEqual(choicesOf(vm, 'soak').map((c) => c.index), [0, 1, 2, 4])
    assert.equal(vm.allChoices[3].isSkipOrDone, true)
    // Each soak choice names its recipient and token; the auxiliary label is told apart.
    assert.deepEqual(
      choicesOf(vm, 'soak').map((c) => [c.targetRef?.kind, c.targetRef?.id, c.tokenType, c.auxiliary]),
      [
        ['investigator', 'inv-1', 'DamageToken', false],
        ['asset', 'asset-bat', 'DamageToken', false],
        ['investigator', 'inv-1', 'HorrorToken', false],
        ['investigator', 'inv-1', 'HorrorToken', true],
      ],
    )
    assert.equal(vm.allChoices[3].tokenType, null)
  })

  await t.test('an attacking enemy is the same for every seat: enemyAttackTargets, then any seat\'s damage assignment', () => {
    const assign = {
      tag: 'QuestionWithSource',
      source: { sourceTag: 'OtherSource', tag: 'EnemyAttackSource', contents: 'enemy-unengaged' },
      tooltip: null,
      question: {
        tag: 'QuestionLabel',
        label: 'Assign 1 damage and 1 horror',
        cards: [],
        question: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'DamageToken' } },
            { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'HorrorToken' } },
          ],
        },
      },
    }
    // Player 1 assigns the attack's damage; player 2 sees the same attacker.
    const game = makeBaseGame({ enemyAttackTargets: [], question: { [PLAYER_1]: assign } })
    assert.equal(interpretGameChoices(game, PLAYER_1).damageAssignment?.attackerId, 'enemy-unengaged')
    assert.deepEqual(interpretGameChoices(game, PLAYER_1).attackingEnemyIds, ['enemy-unengaged'])
    assert.deepEqual(interpretGameChoices(game, PLAYER_2).attackingEnemyIds, ['enemy-unengaged'])
    // Before the assignment, while the attack resolves.
    const resolving = makeBaseGame({ question: {}, enemyAttackTargets: [{ enemy: 'enemy-unengaged', target: { tag: 'InvestigatorTarget', contents: 'inv-1' } }] })
    assert.deepEqual(interpretGameChoices(resolving, PLAYER_2).attackingEnemyIds, ['enemy-unengaged'])
    assert.deepEqual(interpretGameChoices(makeBaseGame({ question: {}, enemyAttackTargets: [] }), PLAYER_2).attackingEnemyIds, [])
  })

  await t.test('interprets skill test commits, controls, and fast window triggers together', () => {
    const game = makeBaseGame({
      skillTest: {
        id: 'st-1',
        investigator: 'inv-1',
        step: 'CommitCardsFromHandToSkillTestStep',
      },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'StartSkillTestButton', investigatorId: 'inv-1' },
            {
              tag: 'TargetLabel',
              target: { tag: 'CardIdTarget', contents: 'hand-card-1' },
              messages: [{ tag: 'SkillTestMessage', contents: { tag: 'SkillTestCommitCard_', contents: [] } }],
            },
            {
              tag: 'AbilityLabel',
              investigatorId: 'inv-1',
              windows: [],
              ability: {
                type: { tag: 'FastAbility', cost: { tag: 'Free' } },
                source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-bat' },
                cardCode: 'c01074',
                tooltip: 'Boost skill',
                displayAs: null,
                index: 5,
                target: null,
                basic: false,
              },
            },
          ],
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.surface, 'skillTest')
    assert.equal(vm.conservation.conserved, true)
    assert.deepEqual(choicesOf(vm, 'startTest').map((c) => c.index), [0])
    assert.equal(vm.allChoices[0].sourceRef?.id, 'inv-1')
    assert.deepEqual(choicesOf(vm, 'applyResults'), [])
    assert.deepEqual(choicesOf(vm, 'commit').map((c) => c.index), [1])
    assert.equal(vm.allChoices[1].kind, 'commit')
    assert.deepEqual(reactionStackOf(vm).fasts.map((c) => c.index), [2])
  })

  await t.test('splits commits from uncommits by the message each runs, and a card named at the commit step is not a commit by itself', () => {
    const wrapped = (inner) => ({ tag: 'SkillTestMessage', contents: { tag: inner, contents: [] } })
    const game = makeBaseGame({
      skillTest: { id: 'st-u', investigator: 'inv-1', step: 'CommitCardsFromHandToSkillTestStep' },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'hand-card-1' }, messages: [wrapped('SkillTestCommitCard_')] },
            { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'committed-1' }, messages: [wrapped('SkillTestUncommitCard_')] },
            { tag: 'StartSkillTestButton', investigatorId: 'inv-1' },
          ],
        },
      },
    })
    const vm = interpretGameChoices(game, PLAYER_1)
    assert.deepEqual(choicesOf(vm, 'commit').map((c) => c.index), [0])
    assert.deepEqual(choicesOf(vm, 'uncommit').map((c) => c.index), [1])

    // A card's own prompt naming a card at that step (no SkillTestCommitCard) is not the test's.
    const other = makeBaseGame({
      skillTest: { id: 'st-u', investigator: 'inv-1', step: 'CommitCardsFromHandToSkillTestStep' },
      question: { [PLAYER_2]: { tag: 'ChooseOne', choices: [{ tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'in-play-card' }, messages: [] }] } },
    })
    assert.equal(questionConcernsSkillTest(other, unwrapQuestion(other.question[PLAYER_2])), false)
  })

  await t.test('never misclassifies FastPlayerWindow InitiatePlayCardWithWindows as a skill test commit', () => {
    const game = makeBaseGame({
      skillTest: {
        id: 'st-2',
        investigator: 'inv-1',
        step: 'SkillTestFastWindow1',
      },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          isWindow: true,
          choices: [
            {
              tag: 'TargetLabel',
              target: { tag: 'CardIdTarget', contents: 'hand-card-1' },
              messages: [{ tag: 'InitiatePlayCardWithWindows' }],
            },
            { tag: 'SkipTriggersButton', investigatorId: 'inv-1' },
          ],
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.conservation.conserved, true)
    assert.deepEqual(choicesOf(vm, 'commit'), [])
    assert.deepEqual(reactionStackOf(vm).fasts.map((c) => c.index), [0])
    assert.equal(reactionStackOf(vm).skipChoice?.index, 1)
  })

  await t.test('gives DamageSoak the damageAssignment surface even while skillTest is still present, and resolves EncounterDeckTarget cleanly', () => {
    const damageDuringSkillTest = makeBaseGame({
      skillTest: {
        id: 'st-3',
        investigator: 'inv-1',
        step: 'ApplySkillTestResultsStep',
      },
      question: {
        [PLAYER_1]: {
          tag: 'QuestionLabel',
          label: 'Assign 1 damage',
          cards: [],
          question: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'DamageToken' } },
            ],
          },
        },
      },
    })
    const vmDamage = interpretGameChoices(damageDuringSkillTest, PLAYER_1)
    assert.equal(vmDamage.surface, 'damageAssignment')
    assert.equal(vmDamage.damageAssignment?.damage, 1)

    const encounterDraw = makeBaseGame({
      phase: 'MythosPhase',
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'TargetLabel', target: { tag: 'EncounterDeckTarget' } },
          ],
        },
      },
    })
    const vmEnc = interpretGameChoices(encounterDraw, PLAYER_1)
    assert.equal(vmEnc.conservation.conserved, true)
    assert.deepEqual(choicesOf(vmEnc, 'fallback'), [])
    assert.equal(choicesOf(vmEnc, 'target').length, 1)
    assert.equal(choicesOf(vmEnc, 'target')[0].targetRef?.kind, 'scenario')
    assert.equal(choicesOf(vmEnc, 'target')[0].targetRef?.id, 'EncounterDeck')
  })

  await t.test('unwraps PayCostQuestion and ChooseOneAtATimeWithAuto and summarizes multi-seat questions', () => {
    const wrapped = {
      tag: 'PayCostQuestion',
      cost: { tag: 'ResourceCost', contents: 2 },
      question: {
        tag: 'ChooseOneAtATimeWithAuto',
        label: 'Resolve all automatically',
        choices: [
          { tag: 'Label', label: 'First' },
          { tag: 'Label', label: 'Second' },
        ],
      },
    }
    const env = unwrapQuestion(wrapped)
    assert.equal(env.costs.length, 1)
    assert.equal(env.indexedChoices.length, 3)
    assert.equal(env.indexedChoices[0].message.label, 'Resolve all automatically')

    const game = makeBaseGame({
      question: {
        [PLAYER_1]: wrapped,
        [PLAYER_2]: {
          tag: 'ChooseOne',
          isWindow: true,
          choices: [
            {
              tag: 'AbilityLabel',
              investigatorId: 'inv-2',
              windows: [{ windowType: { tag: 'DrawCard', contents: null } }],
              ability: {
                type: { tag: 'ReactionAbility', cost: { tag: 'Free' } },
                source: { sourceTag: 'OtherSource', tag: 'InvestigatorSource', contents: 'inv-2' },
                cardCode: 'c01002',
                tooltip: 'Daisy reaction',
                displayAs: null,
                index: 1,
                target: null,
                basic: false,
              },
            },
            { tag: 'SkipTriggersButton', investigatorId: 'inv-2' },
          ],
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.conservation.conserved, true)
    assert.equal(vm.seatQuestions.length, 2)
    const seat2 = vm.seatQuestions.find((s) => s.playerId === PLAYER_2)
    assert.equal(seat2?.investigatorId, 'inv-2')
    assert.equal(seat2?.hasReaction, true)
    assert.equal(seat2?.isSkippable, true)
    assert.equal(seat2?.isCurrentPlayer, false)
  })

  await t.test('never drops an unknown future Message variant (Fallback Conservation Guarantee)', () => {
    const game = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'Label', label: 'Normal option' },
            { tag: 'BrandNewFutureMessage', label: 'Future backend option' },
          ],
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.conservation.conserved, true)
    assert.equal(vm.conservation.interpretedCount, 2)
    assert.deepEqual(choicesOf(vm, 'option').map((c) => c.index), [0])
    assert.deepEqual(choicesOf(vm, 'fallback').map((c) => c.index), [1])
    assert.equal(choicesOf(vm, 'fallback')[0].isFallback, true)
  })

  await t.test('resolves EnemyAttackSource & unknown source tag UUID to enemy entity', () => {
    const game = makeBaseGame({
      enemies: {
        '54dc45cc-7075-48f1-b8d1-e3e51ff530f6': {
          id: '54dc45cc-7075-48f1-b8d1-e3e51ff530f6',
          cardId: 'card-ghoul-minion',
          cardCode: 'c01159',
          placement: { tag: 'InThreatArea', contents: 'inv-1' },
          exhausted: false,
          damage: 0,
        },
      },
      question: {
        [PLAYER_1]: {
          tag: 'QuestionWithSource',
          source: {
            sourceTag: 'OtherSource',
            tag: 'EnemyAttackSource',
            contents: '54dc45cc-7075-48f1-b8d1-e3e51ff530f6',
          },
          tooltip: null,
          question: {
            tag: 'QuestionLabel',
            label: 'Assign 1 damage and 1 horror',
            cards: [],
            question: {
              tag: 'ChooseOne',
              choices: [
                { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'DamageToken' } },
                { tag: 'ComponentLabel', component: { tag: 'InvestigatorComponent', investigatorId: 'inv-1', tokenType: 'HorrorToken' } },
              ],
            },
          },
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.surface, 'damageAssignment')
    assert.equal(vm.promptSourceRef?.kind, 'enemy')
    assert.equal(vm.promptSourceRef?.id, '54dc45cc-7075-48f1-b8d1-e3e51ff530f6')
    assert.equal(vm.promptSourceRef?.cardCode, 'c01159')
  })

  await t.test('preserves ChooseOneAtATime envelope for EnemyPhase enemy attack resolution order', () => {
    const game = makeBaseGame({
      phase: 'EnemyPhase',
      phaseStep: { tag: 'EnemyPhaseStep', contents: 'ResolveAttacksStep' },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOneAtATime',
          choices: [
            {
              tag: 'TargetLabel',
              target: { tag: 'EnemyTarget', contents: 'enemy-engaged-1' },
              messages: [{ tag: 'EnemyAttackMessage' }],
            },
            {
              tag: 'TargetLabel',
              target: { tag: 'EnemyTarget', contents: 'enemy-unengaged' },
              messages: [{ tag: 'EnemyAttackMessage' }],
            },
          ],
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.conservation.conserved, true)
    assert.equal(vm.surface, 'targetPrompt')
    assert.equal(vm.envelope?.leafTag, 'ChooseOneAtATime')
    assert.equal(choicesOf(vm, 'target').length, 2)
    assert.equal(choicesOf(vm, 'target').every((c) => c.targetRef?.kind === 'enemy'), true)
  })

  await t.test('routes FightLabel sub-target selection during inAction to targetPrompt (not basic actionDock fight)', () => {
    const game = makeBaseGame({
      inAction: true,
      question: {
        [PLAYER_1]: {
          tag: 'QuestionWithSource',
          source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-bat' },
          tooltip: null,
          question: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'FightLabel', enemyId: 'enemy-engaged-1' },
              { tag: 'FightLabel', enemyId: 'enemy-unengaged' },
            ],
          },
        },
      },
    })

    const vm = interpretGameChoices(game, PLAYER_1)
    assert.equal(vm.conservation.conserved, true)
    assert.equal(vm.surface, 'targetPrompt')
    assert.equal(choicesOf(vm, 'target').length, 2)
    assert.equal(dock(vm, 'fight').length, 0)
    assert.equal(choicesOf(vm, 'target').every((c) => c.isBasic === false && c.actionCategory === 'fight'), true)
    assert.equal(vm.promptSourceRef?.kind, 'asset')
    assert.equal(vm.promptSourceRef?.id, 'asset-bat')
  })

  await t.test('isGenericChoiceModalQuestion claims Label/Skill/Done prompts and defers specialized legacy modals', () => {
    // 1. Standard Label + Done prompt -> claimed by GenericChoiceModal
    const genericGame = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'QuestionLabel',
          label: 'Choose an effect',
          cards: ['c01006'],
          question: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'Label', label: 'Take 1 damage' },
              { tag: 'Label', label: 'Lose 2 resources' },
              { tag: 'Done', label: 'Skip' },
            ],
          },
        },
      },
    })
    assert.equal(isGenericChoiceModalQuestion(genericGame, PLAYER_1), true)

    // 2. Deck search / focusedCards -> deferred to legacy ChoiceModal
    const focusedGame = makeBaseGame({
      focusedCards: [{ tag: 'PlayerCard', contents: { id: 'fc-1', cardCode: 'c01006' } }],
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [{ tag: 'Label', label: 'Draw card' }],
        },
      },
    })
    assert.equal(isGenericChoiceModalQuestion(focusedGame, PLAYER_1), false)

    // 3. Structured picker (ChooseAmounts) -> deferred to legacy ChoiceModal
    const amountsGame = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'ChooseAmounts',
          label: 'Spend clues',
          amountTargetValue: { tag: 'TotalAmountTarget', contents: 2 },
          amountChoices: [],
        },
      },
    })
    assert.equal(isGenericChoiceModalQuestion(amountsGame, PLAYER_1), false)

    // 4. Investigator-only TargetLabel prompt -> handled by TargetPromptBar (not ChoiceModal)
    const invTargetGame = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'TargetLabel', target: { tag: 'InvestigatorTarget', contents: 'inv-1' }, messages: [] },
            { tag: 'TargetLabel', target: { tag: 'InvestigatorTarget', contents: 'inv-2' }, messages: [] },
          ],
        },
      },
    })
    assert.equal(isGenericChoiceModalQuestion(invTargetGame, PLAYER_1), false)
    assert.equal(isTargetPromptHandledByHud(invTargetGame, PLAYER_1), true)

    assert.equal(targetsOnMap(invTargetGame, interpretGameChoices(invTargetGame, PLAYER_1)), false, 'investigators are drawn in the HUD')

    // 4b. Targets all drawn on the map (locations, an enemy at one): picked on the map.
    const onMapGame = (targets, extra = []) => makeBaseGame({
      question: { [PLAYER_1]: { tag: 'ChooseOne', choices: [
        ...targets.map(([tag, id]) => ({ tag: 'TargetLabel', target: { tag, contents: id }, messages: [] })),
        ...extra,
      ] } },
    })
    const mapOf = (targets) => {
      const g = onMapGame(targets)
      const vm = interpretGameChoices(g, PLAYER_1)
      return vm.surface === 'targetPrompt' && targetsOnMap(g, vm)
    }
    assert.equal(mapOf([['LocationTarget', 'loc-1'], ['LocationTarget', 'loc-2']]), true, 'locations')
    assert.equal(mapOf([['LocationTarget', 'loc-1'], ['EnemyTarget', 'enemy-unengaged']]), true, 'an enemy at a location')
    assert.equal(mapOf([['LocationTarget', 'loc-1'], ['EnemyTarget', 'enemy-on-teammate']]), false, 'an engaged enemy is in the HUD')
    const labelled = onMapGame([['LocationTarget', 'loc-1']], [{ tag: 'Label', label: '$some.option', messages: [] }])
    assert.equal(targetsOnMap(labelled, interpretGameChoices(labelled, PLAYER_1)), true, 'a plain button stands beside them on the bar')
    assert.equal(questionScreen(labelled, PLAYER_1), 'targetPrompt')
    const inHud = onMapGame([['InvestigatorTarget', 'inv-1']], [{ tag: 'Label', label: '$some.option', messages: [] }])
    assert.equal(questionScreen(inHud, PLAYER_1), 'genericChoice', 'a target off the map keeps the list in front')

    // 5. Mulligan (doneWithMulligan + in-hand TargetLabels) -> non-blocking TargetPromptBar (NOT blocking modal)
    const mulliganGame = makeBaseGame({
      inSetup: true,
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'Label', label: 'doneWithMulligan', messages: [{ tag: 'FinishedWithMulligan', contents: 'inv-1' }] },
            { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'hand-card-1' }, messages: [{ tag: 'DiscardCard' }] },
          ],
        },
      },
    })
    const mulliganVm = interpretGameChoices(mulliganGame, PLAYER_1)
    assert.equal(mulliganVm.surface, 'targetPrompt')
    assert.equal(isGenericChoiceModalQuestion(mulliganGame, PLAYER_1, mulliganVm), false)
    assert.equal(isTargetPromptHandledByHud(mulliganGame, PLAYER_1, mulliganVm), true)

    // The label's wording decides nothing: a card's own option that mentions a mulligan is a choice,
    // not the mulligan's done button.
    const wordingGame = makeBaseGame({
      question: { [PLAYER_1]: { tag: 'ChooseOne', choices: [
        { tag: 'Label', label: '$pennyWhite.mulliganAgain', messages: [{ tag: 'DrawCards', contents: [] }] },
        { tag: 'Label', label: 'r2', messages: [] },
      ] } },
    })
    assert.deepEqual(interpretGameChoices(wordingGame, PLAYER_1).allChoices.map((c) => c.isSkipOrDone), [false, false])
  })

  await t.test('buildScenarioSymbolTokenReference resolves counts and Easy/Standard vs Hard/Expert effects', () => {
    setActivePinia(createPinia())
    const refCard = {
      code: '01104',
      text: '쉬움 / 보통\n[skull]: -X. X 는 [[구울]] 적의 수입니다.\n[cultist]: -1. 실패하면 공포 1.\n[tablet]: -2. 구울이 있으면 피해 1.',
      back_text: '어려움 / 전문가\n[skull]: -2.\n[cultist]: 다른 혼돈 토큰을 하나 더 공개합니다.\n[tablet]: -4.',
    }
    const parsedStd = parseScenarioReferenceLines(refCard.text)
    assert.ok(parsedStd.Skull?.includes('[[구울]]'))
    assert.ok(parsedStd.Cultist?.includes('-1'))

    const game = makeBaseGame({
      scenario: {
        id: 'c01104',
        reference: 'c01104',
        difficulty: 'Standard',
        chaosBag: {
          chaosTokens: [
            { id: 't1', face: 'Skull' },
            { id: 't2', face: 'Skull' },
            { id: 't3', face: 'Cultist' },
            { id: 't4', face: 'Tablet' },
            { id: 't5', face: 'Zero' },
          ],
        },
      },
    })
    const entries = buildScenarioSymbolTokenReference(
      game,
      game.scenario,
      { getDbCard: (code) => (code === '01104' ? refCard : undefined) },
      (k) => k,
      () => false,
    )
    assert.equal(entries.length, 3)
    assert.equal(entries[0].face, 'Skull')
    assert.equal(entries[0].count, 2)
    assert.ok(entries[0].effectHtml?.includes('font-weight: bold">구울</span>'))
    assert.equal(entries[1].face, 'Cultist')
    assert.equal(entries[1].count, 1)

    // Hard difficulty uses back_text
    game.scenario.difficulty = 'Hard'
    const hardEntries = buildScenarioSymbolTokenReference(
      game,
      game.scenario,
      { getDbCard: (code) => (code === '01104' ? refCard : undefined) },
      (k) => k,
      () => false,
    )
    assert.ok(hardEntries[2].effectHtml?.includes('-4'))
  })

  await t.test('resolveEntityOverlayImageId and ThumbnailUrl respect flipped Agenda/Act/Enemy/Story/Location faces', () => {
    setActivePinia(createPinia())
    const game = makeBaseGame({
      agendas: {
        'c10181': {
          id: 'c10181',
          deckId: 1,
          doom: 0,
          flipped: true,
          sequence: { step: 1, side: 'B' },
          tokens: {},
          treacheries: [],
          modifiers: [],
          printedDoomThreshold: 6,
          modifiedDoomThreshold: 6,
        },
      },
      acts: {
        'c01108': {
          id: 'c01108',
          deckId: 1,
          sequence: { number: 1, side: 'B' },
          tokens: {},
          treacheries: [],
          cardsUnderneath: [],
          breaches: null,
          keys: [],
          modifiers: [],
        },
      },
    })

    const agendaRef = { kind: 'agenda', id: 'c10181', cardCode: 'c10181' }
    assert.equal(resolveEntityOverlayImageId(game, agendaRef), '10181b')
    assert.ok(resolveEntityThumbnailUrl(game, agendaRef)?.includes('10181b'))

    const actRef = { kind: 'act', id: 'c01108', cardCode: 'c01108' }
    assert.equal(resolveEntityOverlayImageId(game, actRef), '01108b')
  })

  await t.test('resolvePromptHeader infers contextual prompts across Question/Message/TargetLabel variants and findAgendaActAdvance detects flip advances', () => {
    setActivePinia(createPinia())
    const fakeT = (key, params = {}) => {
      if (key === 'hud.prompts.withSource') return `${params.source} — ${params.prompt}`
      if (key === 'hud.prompts.withCountExact') return `${params.prompt} (${params.count}개 선택)`
      if (key === 'hud.prompts.withCountUpTo') return `${params.prompt} (최대 ${params.count}개 선택)`
      if (key === 'hud.prompts.payCost') return `비용 지불 — ${params.cost}`
      return key
    }
    const fakeDb = { getDbCard: () => undefined }

    // 1. ChooseN(2) + RefillSlots
    const slotGame = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'ChooseN',
          amount: 2,
          choices: [
            { tag: 'TargetLabel', target: { tag: 'AssetTarget', contents: 'asset-bat' }, messages: [{ tag: 'RefillSlots' }] },
          ],
        },
      },
    })
    assert.equal(
      resolvePromptHeader(interpretGameChoices(slotGame, PLAYER_1), slotGame, fakeDb, fakeT),
      'hud.prompts.refillSlots (2개 선택)',
    )

    // 2. ChooseUpToN(3) + Exhaust
    const exhaustGame = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'ChooseUpToN',
          amount: 3,
          choices: [
            { tag: 'TargetLabel', target: { tag: 'AssetTarget', contents: 'asset-bat' }, messages: [{ tag: 'ExhaustMessage', contents: { tag: 'Exhaust_', contents: {} } }] },
          ],
        },
      },
    })
    assert.equal(
      resolvePromptHeader(interpretGameChoices(exhaustGame, PLAYER_1), exhaustGame, fakeDb, fakeT),
      'hud.prompts.exhaustTarget (최대 3개 선택)',
    )

    // 3. SkillLabel fallback
    const skillGame = makeBaseGame({
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [{ tag: 'SkillLabel', skillType: 'SkillWillpower' }],
        },
      },
    })
    assert.equal(
      resolvePromptHeader(interpretGameChoices(skillGame, PLAYER_1), skillGame, fakeDb, fakeT, { defaultStyle: 'choice' }),
      'hud.prompts.chooseSkill',
    )

    // 3b. A question that names nothing (the Cardroom's 결과 적용, a bare Label) is headed by what lies
    // face up when something does (state), and by the plain default when nothing does.
    const bare = { [PLAYER_1]: { tag: 'ChooseOne', choices: [{ tag: 'Label', label: '$label.applyResults', messages: [] }] } }
    const token = { chaosTokenId: 'tk', chaosTokenFace: 'MinusOne', chaosTokenSealed: false, chaosTokenCancelled: false, id: 'tk', face: 'MinusOne' }
    const headerOf = (g) => resolvePromptHeader(interpretGameChoices(g, PLAYER_1), g, fakeDb, fakeT, { defaultStyle: 'choice' })
    assert.equal(headerOf(makeBaseGame({ question: bare })), 'hud.prompts.defaultChoice')
    assert.equal(headerOf(makeBaseGame({ question: bare, focusedChaosTokens: [token] })), 'hud.windows.RevealChaosToken')
    assert.equal(headerOf(makeBaseGame({ question: bare, focusedCards: [{ tag: 'PlayerCard', contents: { id: 'shown', cardCode: 'c01088' } }] })), 'hud.dock.cardsFaceUp')

    // 4. findAgendaActAdvance detects single TargetLabel(AgendaTarget, [AdvanceAgendaBy]) and ActTarget([AdvanceAct])
    const agendaAdvGame = makeBaseGame({
      agendas: {
        'c01105': {
          id: 'c01105',
          deckId: 1,
          doom: 0,
          flipped: true,
          sequence: { step: 1, side: 'B' },
          tokens: {},
          treacheries: [],
          modifiers: [],
          printedDoomThreshold: 3,
          modifiedDoomThreshold: 3,
        },
      },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            { tag: 'TargetLabel', target: { tag: 'AgendaTarget', contents: 'c01105' }, messages: [{ tag: 'AdvanceAgendaBy', contents: ['c01105', 'AgendaAdvancedWithDoom'] }] },
          ],
        },
      },
    })
    const agendaAdv = findAgendaActAdvance(agendaAdvGame, PLAYER_1)
    assert.ok(agendaAdv, 'findAgendaActAdvance should detect single AdvanceAgendaBy choice')
    assert.equal(agendaAdv.kind, 'agenda')
    assert.equal(agendaAdv.stepLabel, '1b')
    assert.equal(agendaAdv.artId, '01105b')

    // 5. ST.7: ordering simultaneous results (Fight damage + Overpower draw) is not the test screen's
    const stOrderGame = makeBaseGame({
      enemies: {
        'enemy-ghoul': {
          id: 'enemy-ghoul',
          cardCode: 'c01161',
          cardId: 'card-ghoul',
          placement: { tag: 'InThreatArea', contents: 'inv-1' },
        },
      },
      skillTest: {
        id: 'st-order',
        investigator: 'inv-1',
        step: 'ApplySkillTestResultsStep',
        action: 'Fight',
        target: { tag: 'EnemyTarget', contents: 'enemy-ghoul' },
        committedCards: [],
      },
      skillTestResults: {
        skillTestResultsSkillValue: 6,
        skillTestResultsIconValue: 0,
        skillTestResultsChaosTokensValue: 0,
        skillTestResultsDifficulty: 0,
        skillTestResultsResultModifiers: 0,
        skillTestResultsSuccess: true,
      },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            {
              tag: 'Label',
              label: 'Damage Ravenous Ghoul',
              messages: [
                { tag: 'SkillTestMessage', contents: { tag: 'Successful_', contents: [['Fight', { tag: 'EnemyTarget', contents: 'enemy-ghoul' }]] } },
                { tag: 'SkillTestMessage', contents: { tag: 'SkillTestResultOptions_', contents: [] } },
              ],
            },
            {
              tag: 'Label',
              label: '$name __name=s:"01091" name=s:"Overpower"',
              messages: [
                { tag: 'DrawCards', contents: ['inv-1', { cardDrawAmount: 1 }] },
                { tag: 'SkillTestMessage', contents: { tag: 'SkillTestResultOptions_', contents: [] } },
              ],
            },
          ],
        },
      },
    })
    const stOrderHub = interpretGameChoices(stOrderGame, PLAYER_1)
    // ST.7: the test is applying its results, so ordering them is no longer the test
    // screen's question; it is asked as any other choice would be.
    assert.notEqual(stOrderHub.surface, 'skillTest')
    assert.equal(questionConcernsSkillTest(stOrderGame, unwrapQuestion(stOrderGame.question[PLAYER_1])), false)
    // Every choice ends in SkillTestResultOptions [the rest]: a result order, two results left
    // (each choice offered counts, whatever its rest says); the card a result names, by its label.
    assert.equal(resultsLeft(stOrderGame, stOrderHub.allChoices), 2)
    // Where each result comes from: the fight's own result names the enemy (its Successful
    // message), Overpower by its label; a token's label is its face.
    const [fightResult, overpower] = stOrderHub.allChoices
    assert.deepEqual(resultSource(stOrderGame, fightResult), { kind: 'target', target: { tag: 'EnemyTarget', contents: 'enemy-ghoul' } })
    assert.deepEqual(resultSource(stOrderGame, overpower), { kind: 'card', code: '01091', committedBy: null })
    assert.deepEqual(resultSource(stOrderGame, { ...overpower, message: { tag: 'Label', label: '{elderThing}', messages: [] } }), { kind: 'token', face: 'ElderThing' })
    assert.equal(resultsLeft({ ...stOrderGame, skillTest: null }, stOrderHub.allChoices), null)
    // A seat with nothing to answer is not watching a test that is applying its results.
    assert.equal(interpretGameChoices({ ...stOrderGame, question: {} }, PLAYER_1).surface, 'idle')
    // Still being decided (ST.6): the same seat with nothing to answer watches the test.
    const deciding = { ...stOrderGame, question: {}, skillTest: { ...stOrderGame.skillTest, step: 'DetermineSuccessOrFailureOfSkillTestStep' } }
    assert.equal(interpretGameChoices(deciding, PLAYER_1).surface, 'skillTest')
  })

  await t.test('yields SkillTest focus when a mid-test reaction triggers a nested action (Ursula Downs Investigate) and classifies non-window hand plays as playCard', () => {
    const nestedInvestigateGame = makeBaseGame({
      inAction: true,
      skillTest: {
        id: 'c821a317-7fa0-4b50-b4b7-530d6656c759',
        investigator: 'inv-1',
        action: 'Fight',
        step: 'ApplySkillTestResultsStep',
        result: { tag: 'SucceededBy', contents: ['NonAutomatic', 1] },
      },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOne',
          choices: [
            {
              tag: 'AbilityLabel',
              investigatorId: 'inv-1',
              windows: [],
              ability: {
                type: {
                  tag: 'ActionAbility',
                  actions: { tag: 'SingleAction', contents: 'Investigate' },
                  skillTypes: { tag: 'AbilitySkill', contents: 'SkillIntellect' },
                  cost: { tag: 'ActionCost', contents: 0 },
                },
                source: { sourceTag: 'OtherSource', tag: 'LocationSource', contents: 'loc-1' },
                cardCode: 'c01111',
                tooltip: null,
                displayAs: null,
                index: 103,
                target: null,
                basic: true,
              },
            },
            {
              tag: 'TargetLabel',
              target: { tag: 'CardIdTarget', contents: 'hand-card-1' },
              messages: [{ tag: 'InitiatePlayCardWithWindows' }],
            },
          ],
        },
      },
    })

    const vm = interpretGameChoices(nestedInvestigateGame, PLAYER_1)
    assert.equal(vm.conservation.conserved, true)
    assert.equal(vm.surface, 'actions')
    assert.deepEqual(dock(vm, 'investigate').map((c) => c.index), [0])
    assert.deepEqual(dock(vm, 'playCard').map((c) => c.index), [1])
    assert.equal(vm.allChoices[1].kind, 'action')
    assert.deepEqual(reactionStackOf(vm).fasts, [])

    const promptKey = resolvePromptHeader(
      vm,
      nestedInvestigateGame,
      { dbCardsIndex: new Map() },
      (k) => k,
      { choices: [...dock(vm, 'investigate'), ...dock(vm, 'playCard')], defaultStyle: 'target' },
    )
    assert.equal(promptKey, 'hud.prompts.triggeredInvestigate')

    // Attack of Opportunity ChooseOneAtATime during the same ApplySkillTestResultsStep: not the test's own
    // business (questionConcernsSkillTest), so it is answered where it would be outside a test
    const aooDuringTest = makeBaseGame({
      inAction: true,
      skillTest: {
        id: 'c821a317-7fa0-4b50-b4b7-530d6656c759',
        investigator: 'inv-1',
        action: 'Fight',
        step: 'ApplySkillTestResultsStep',
      },
      question: {
        [PLAYER_1]: {
          tag: 'ChooseOneAtATime',
          choices: [
            {
              tag: 'TargetLabel',
              target: { tag: 'EnemyTarget', contents: 'enemy-unengaged' },
              messages: [{ tag: 'EnemyAttackMessage', contents: { tag: 'EnemyAttack_' } }],
            },
          ],
        },
      },
    })
    const vmAoo = interpretGameChoices(aooDuringTest, PLAYER_1)
    assert.equal(vmAoo.surface, 'targetPrompt')
    const aooHeader = resolvePromptHeader(
      vmAoo,
      aooDuringTest,
      { dbCardsIndex: new Map() },
      (k) => k,
      { choices: choicesOf(vmAoo, 'target'), defaultStyle: 'target' },
    )
    assert.equal(aooHeader, 'hud.prompts.enemyAttackOrder')
  })

  await t.test('choiceForm gives every message tag the form the generic choice screen draws it in', async () => {
    const { MessageType } = await server.ssrLoadModule('/src/arkham/types/Message.ts')
    const own = {
      Info: 'info', CardLabel: 'card', PortraitLabel: 'portrait', ChaosTokenLabel: 'chaosToken',
      TarotLabel: 'tarot', ConnectionLabel: 'connection', Done: 'done', Label: 'label',
      TooltipLabel: 'tooltip', CostLabel: 'cost', InvalidLabel: 'invalid', SkillLabel: 'skill',
      SkillLabelWithLabel: 'skillWithLabel', AbilityLabel: 'ability',
    }
    for (const tag of Object.values(MessageType)) {
      const shown = choiceForm({ tag })
      assert.equal(shown.form, own[tag] ?? 'entity', tag)
      // A form of its own hands the message back, typed to its variant.
      if (own[tag]) assert.equal(shown.message.tag, tag)
    }
  })

  await t.test('an EffectActionButton names its effect, so a component finds its button by the effect id', () => {
    const effectButton = { tag: 'EffectActionButton', effectId: 'effect-1', tooltip: 'Take an action' }
    const inWindow = interpretGameChoices(makeBaseGame({ question: { [PLAYER_1]: { tag: 'ChooseOne', isPlayerWindow: true, choices: [effectButton] } } }), PLAYER_1)
    assert.equal(inWindow.allChoices[0].kind, 'action')
    assert.equal(inWindow.allChoices[0].sourceRef?.id, 'effect-1')
    const asked = interpretGameChoices(makeBaseGame({ question: { [PLAYER_1]: { tag: 'ChooseOne', choices: [effectButton] } } }), PLAYER_1)
    assert.equal(asked.allChoices[0].kind, 'option')
    assert.equal(asked.surface, 'genericChoice')
  })
  await t.test("what a search still holds is state, never read as what the question is about", () => {
    const searching = (question) => {
      const g = makeBaseGame({ question: { [PLAYER_1]: question } })
      g.investigators['inv-1'] = { ...g.investigators['inv-1'], searchSource: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-bat' }, foundCards: { FromDeck: [{ tag: 'PlayerCard', contents: { id: 'deck-card-1', cardCode: 'c01030' } }] } }
      return g
    }
    const pick = (tag, id) => ({ tag: 'TargetLabel', target: { tag, contents: id }, messages: [] })
    const asks = (...choices) => searching({ tag: 'ChooseOne', choices })
    for (const [what, g] of [
      ['a found card', asks(pick('CardIdTarget', 'deck-card-1'))],
      // For my next trick... plays the found card; Dexter Drake's reaction then asks a card in hand, the search still open.
      ['cards in hand', asks(pick('CardIdTarget', 'hand-card-1'), pick('CardIdTarget', 'hand-card-2'))],
      ['a card in play and one in hand', asks(pick('AssetTarget', 'asset-bat'), pick('CardIdTarget', 'hand-card-1'))],
      ['only its 완료', asks({ tag: 'Done', label: 'Done', messages: [] })],
    ]) {
      assert.equal(questionScreen(g, PLAYER_1), 'choiceWindow', what)
      assert.equal(faceUp(g, PLAYER_1), null, `${what}: the found cards are not a reveal`)
      assert.equal(interpretGameChoices(g, PLAYER_1).promptSourceRef, null, `${what}: not headed with what is searching`)
    }
    const onMap = asks(pick('LocationTarget', 'loc-1'), pick('LocationTarget', 'loc-2'))
    assert.equal(questionScreen(onMap, PLAYER_1), 'targetPrompt', 'a place is picked on the map, a search open or not')
  })
  await t.test('cardPlace: a card a choice points at is found where it is now', () => {
    const g = makeBaseGame({ cards: { 'set-aside-1': { tag: 'PlayerCard', contents: { id: 'set-aside-1', cardCode: 'c01030' } } } })
    g.investigators['inv-2'] = { ...g.investigators['inv-2'], discard: [{ tag: 'CardContents', id: 'discarded-1', cardCode: 'c01030' }] }
    g.assets['asset-in-hand'] = { ...g.assets['asset-bat'], id: 'asset-in-hand', cardId: 'hand-card-1', placement: { tag: 'StillInHand', contents: 'inv-1' } }
    const placeOf = (tag, contents) => cardPlace(g, resolveTargetEntity(g, { tag, contents }))
    assert.deepEqual(placeOf('CardIdTarget', 'hand-card-1'), { zone: 'hand', owner: 'inv-1' })
    assert.deepEqual(placeOf('AssetTarget', 'asset-in-hand'), { zone: 'hand', owner: 'inv-1' }, 'an asset still in a hand')
    assert.deepEqual(placeOf('CardIdTarget', 'hand-card-3'), { zone: 'hand', owner: 'inv-2' })
    assert.deepEqual(placeOf('CardIdTarget', 'discarded-1'), { zone: 'discard', owner: 'inv-2' })
    assert.deepEqual(placeOf('AssetTarget', 'asset-bat'), { zone: 'inPlay' })
    assert.deepEqual(placeOf('LocationTarget', 'loc-1'), { zone: 'inPlay' })
    assert.deepEqual(placeOf('CardIdTarget', 'set-aside-1'), { zone: 'other' })
    assert.equal(placeOf('CardIdTarget', 'nowhere'), null)
    assert.equal(placeOf('InvestigatorTarget', 'inv-1'), null, 'no card to draw')
  })
})
