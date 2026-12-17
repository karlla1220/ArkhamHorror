import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { createServer } from 'vite'
import { createSSRApp, defineComponent, h, provide, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'

if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map()
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      mem.set(k, String(v))
    },
    removeItem: (k) => {
      mem.delete(k)
    },
    clear: () => mem.clear(),
  }
}
if (typeof globalThis.sessionStorage === 'undefined') {
  const mem = new Map()
  globalThis.sessionStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      mem.set(k, String(v))
    },
    removeItem: (k) => {
      mem.delete(k)
    },
    clear: () => mem.clear(),
  }
}

// BottomDeckDock renders EncounterDeck, whose useEscape registers a window keydown listener at setup.
if (typeof globalThis.window === 'undefined') {
  globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} }
}

const PLAYER_1 = 'player-1'
const PLAYER_2 = 'player-2'

function makeRichGame(overrides = {}) {
  const base = {
    id: 'game-smoke-1',
    name: 'Smoke Test Game',
    phase: 'InvestigationPhase',
    phaseStep: { tag: 'InvestigationPhaseStep', contents: 'InvestigatorTakesActionStep' },
    scenarioSteps: 12,
    activeInvestigatorId: 'inv-1',
    activePlayerId: PLAYER_1,
    leadInvestigatorId: 'inv-1',
    playerOrder: ['inv-1', 'inv-2'],
    playerCount: 2,
    inSetup: false,
    inAction: false,
    totalDoom: 1,
    totalClues: 2,
    focusedCards: [],
    focusedTarotCards: [],
    focusedChaosTokens: [],
    skillTestChaosTokens: [],
    highlightedCards: [],
    foundCards: {},
    modifiers: [],
    cards: {
      'card-ghoul': {
        tag: 'EncounterCard',
        contents: {
          id: 'card-ghoul',
          cardCode: 'c01159',
          title: 'Ghoul Minion',
          encounterSet: 'TheGathering',
        },
      },
      'card-mind-over-matter': {
        tag: 'PlayerCard',
        contents: {
          id: 'card-mind-over-matter',
          cardCode: 'c01036',
          title: 'Mind over Matter',
        },
      },
      'card-guts': {
        tag: 'PlayerCard',
        contents: {
          id: 'card-guts',
          cardCode: 'c01089',
          title: 'Guts',
        },
      },
      'card-pistol': {
        tag: 'PlayerCard',
        contents: {
          id: 'card-pistol',
          cardCode: 'c01006',
          title: "Roland's .38 Special",
        },
      },
    },
    investigators: {
      'inv-1': {
        id: 'inv-1',
        playerId: PLAYER_1,
        cardId: 'card-inv-1',
        cardCode: 'c01001',
        art: 'c01001',
        class: 'Guardian',
        form: { tag: 'RegularForm' },
        name: { title: 'Roland Banks', subtitle: 'The Fed' },
        location: 'loc-1',
        remainingActions: 3,
        actionsTaken: [],
        resources: 4,
        clues: 1,
        damage: 1,
        horror: 0,
        assignedHealthDamage: 0,
        assignedSanityDamage: 0,
        health: 9,
        sanity: 5,
        willpower: 3,
        intellect: 3,
        combat: 4,
        agility: 2,
        modifiedWillpower: 3,
        modifiedIntellect: 3,
        modifiedCombat: 4,
        modifiedAgility: 2,
        endedTurn: false,
        additionalActions: [],
        cardsUnderneath: [],
        bondedCards: [],
        sealedChaosTokens: [],
        tokens: { Resource: 4, Clue: 1, Damage: 1 },
        modifiers: [],
        eliminated: false,
        defeated: false,
        resigned: false,
        hand: [
          {
            tag: 'PlayerCard',
            contents: { id: 'card-guts', cardCode: 'c01089' },
          },
          {
            tag: 'PlayerCard',
            contents: { id: 'card-mind-over-matter', cardCode: 'c01036' },
          },
        ],
        discard: [],
        deck: [],
        assets: ['asset-pistol'],
        events: [],
        skills: [],
        treacheries: [],
        engagedEnemies: ['enemy-ghoul'],
        slots: [
          { tag: 'HandSlot', empty: false, assets: ['asset-pistol'] },
          { tag: 'HandSlot', empty: true, assets: [] },
          { tag: 'BodySlot', empty: true, assets: [] },
        ],
      },
      'inv-2': {
        id: 'inv-2',
        playerId: PLAYER_2,
        cardId: 'card-inv-2',
        cardCode: 'c01002',
        art: 'c01002',
        class: 'Seeker',
        form: { tag: 'RegularForm' },
        name: { title: 'Daisy Walker', subtitle: 'The Librarian' },
        location: 'loc-1',
        remainingActions: 3,
        actionsTaken: [],
        resources: 5,
        clues: 2,
        damage: 0,
        horror: 1,
        assignedHealthDamage: 0,
        assignedSanityDamage: 0,
        health: 5,
        sanity: 9,
        willpower: 3,
        intellect: 5,
        combat: 2,
        agility: 2,
        modifiedWillpower: 3,
        modifiedIntellect: 5,
        modifiedCombat: 2,
        modifiedAgility: 2,
        endedTurn: false,
        additionalActions: [],
        cardsUnderneath: [],
        bondedCards: [],
        sealedChaosTokens: [],
        tokens: { Resource: 5, Clue: 2, Horror: 1 },
        modifiers: [],
        eliminated: false,
        defeated: false,
        resigned: false,
        hand: [
          {
            tag: 'PlayerCard',
            contents: { id: 'card-mind-over-matter', cardCode: 'c01036' },
          },
        ],
        discard: [],
        deck: [],
        assets: [],
        events: [],
        skills: [],
        treacheries: [],
        engagedEnemies: ['enemy-ghoul'],
        slots: [
          { tag: 'HandSlot', empty: true, assets: [] },
          { tag: 'HandSlot', empty: true, assets: [] },
        ],
      },
    },
    locations: {
      'loc-1': {
        id: 'loc-1',
        cardId: 'card-loc-1',
        cardCode: 'c01111',
        revealed: true,
        shroud: 2,
        tokens: { Clue: 2 },
        modifiers: [],
      },
      'loc-2': {
        id: 'loc-2',
        cardId: 'card-loc-2',
        cardCode: 'c01112',
        revealed: false,
        shroud: 3,
        tokens: {},
        modifiers: [],
      },
    },
    enemies: {
      'enemy-ghoul': {
        id: 'enemy-ghoul',
        cardId: 'card-ghoul',
        cardCode: 'c01159',
        placement: { tag: 'InThreatArea', contents: 'inv-1' },
        engagedInvestigators: ['inv-1'],
        exhausted: false,
        damage: 0,
        assignedDamage: 0,
        modifiedHealth: 2,
        modifiedFight: 2,
        modifiedEvade: 2,
        health: { tag: 'Static', contents: 2 },
        fight: { tag: 'Static', contents: 2 },
        evade: { tag: 'Static', contents: 2 },
        healthDamage: 1,
        sanityDamage: 1,
        tokens: {},
        modifiers: [],
        treacheries: [],
        assets: [],
        events: [],
        skills: [],
        keys: [],
        sealedChaosTokens: [],
        asSelfLocation: null,
      },
    },
    assets: {
      'asset-pistol': {
        id: 'asset-pistol',
        cardId: 'card-pistol',
        cardCode: 'c01006',
        owner: 'inv-1',
        controller: 'inv-1',
        placement: { tag: 'InPlayArea', contents: 'inv-1' },
        exhausted: false,
        tokens: { Ammo: 4 },
        health: null,
        sanity: null,
        modifiers: [],
      },
    },
    events: {},
    skills: {},
    treacheries: {},
    acts: {
      'c01108': {
        id: 'c01108',
        deckId: 1,
        sequence: { number: 1, side: 'A' },
        tokens: { Clue: 2 },
        treacheries: [],
        cardsUnderneath: [],
        breaches: null,
        keys: [],
        modifiers: [],
      },
    },
    agendas: {
      'c01105': {
        id: 'c01105',
        deckId: 1,
        doom: 1,
        sequence: { step: 1, side: 'A' },
        flipped: false,
        tokens: { Doom: 1 },
        treacheries: [],
        modifiers: [],
        printedDoomThreshold: 3,
        modifiedDoomThreshold: 3,
      },
    },
    stories: {},
    keys: {},
    concealed: {},
    skillTest: null,
    skillTestResults: null,
    question: {},
    scenario: {
      id: 'c01104',
      counts: {},
      tokens: {},
      reference: 'c01104',
      difficulty: 'Standard',
      name: { title: 'The Gathering', subtitle: null },
      hasEncounterDeck: true,
      encounterDeck: [
        { id: 'enc-1', cardCode: 'c01159', title: 'Ghoul Minion' },
        { id: 'enc-2', cardCode: 'c01160', title: 'Rotting Remains' },
      ],
      discard: [{ id: 'enc-3', cardCode: 'c01161', title: 'Ancient Evils' }],
      victoryDisplay: [],
      agendaStack: { 1: [{ tag: 'EncounterCard', contents: { id: 'ag-2', cardCode: 'c01106' } }] },
      completedAgendaStack: { 1: [] },
      actStack: { 1: [{ tag: 'EncounterCard', contents: { id: 'ac-2', cardCode: 'c01109' } }] },
      completedActStack: { 1: [] },
      cardsUnderAgendaDeck: [],
      cardsNextToAgendaDeck: [],
      cardsUnderActDeck: [],
      cardsNextToActDeck: [],
      chaosBag: {
        chaosTokens: [
          { id: 'tok-1', face: 'Zero', cancelled: false, ignored: false },
          { id: 'tok-2', face: 'Skull', cancelled: false, ignored: false },
          { id: 'tok-3', face: 'Skull', cancelled: false, ignored: false },
          { id: 'tok-4', face: 'Cultist', cancelled: false, ignored: false },
        ],
      },
    },
  }
  return { ...base, ...overrides }
}

function makeSkillTest(overrides = {}) {
  return {
    id: 'st-smoke-1',
    investigator: 'inv-2',
    action: 'Fight',
    source: { sourceTag: 'OtherSource', tag: 'EnemySource', contents: 'enemy-ghoul' },
    sourceCard: 'card-ghoul',
    target: { tag: 'EnemyTarget', contents: 'enemy-ghoul' },
    targetCard: 'card-ghoul',
    skills: ['SkillCombat'],
    baseValue: { tag: 'SkillBaseValue' },
    modifiedDifficulty: 2,
    modifiedSkillValue: 2,
    committedCards: [],
    committedBy: {},
    revealedChaosTokens: [],
    resolvedChaosTokens: [],
    setAsideChaosTokens: [],
    result: { tag: 'Unrun' },
    resultForced: false,
    step: 'SkillTestFastWindow1',
    ...overrides,
  }
}

test('HUD & modal components mount and SSR-render without TDZ or runtime errors', async (t) => {
  const server = await createServer({
    root: resolve(process.cwd()),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  })

  try {
      const [
      { provideActionHub },
      { provideBoardHighlight },
      { useDbCardStore },
      { escapeIconPlaceholders },
      { iconPlaceholderPattern },
      { default: SkillTestFocusModal },
      { default: DamageSoakModal },
      { default: GenericChoiceModal },
      { default: AgendaActAdvanceSpotlight },
      { default: ActionCommandDock },
      { default: ActionPickerModal },
      { default: PhaseAndReactionDock },
      { default: TargetPromptBar },
      { default: CharacterThreatCluster },
      { default: InvestigatorHudDock },
      { default: ScenarioTopBar },
      { default: BottomDeckDock },
      { default: CardRevealFocusModal },
      { default: FocusSurfaceBoundary },
    ] = await Promise.all([
      server.ssrLoadModule('/src/arkham/composables/useActionHub.ts'),
      server.ssrLoadModule('/src/arkham/composables/useBoardHighlight.ts'),
      server.ssrLoadModule('/src/stores/dbCards.ts'),
      server.ssrLoadModule('/src/locales/messages.ts'),
      server.ssrLoadModule('/src/arkham/icons.ts'),
      server.ssrLoadModule('/src/arkham/ux/components/SkillTestFocusModal.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/DamageSoakModal.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/GenericChoiceModal.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/AgendaActAdvanceSpotlight.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/ActionCommandDock.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/ActionPickerModal.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/PhaseAndReactionDock.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/TargetPromptBar.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/CharacterThreatCluster.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/InvestigatorHudDock.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/ScenarioTopBar.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/BottomDeckDock.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/CardRevealFocusModal.vue'),
      server.ssrLoadModule('/src/arkham/ux/components/FocusSurfaceBoundary.vue'),
    ])

    function escapeTree(val) {
      if (typeof val === 'string') return escapeIconPlaceholders(val)
      if (Array.isArray(val)) return val.map(escapeTree)
      if (val && typeof val === 'object') {
        const out = {}
        for (const [k, v] of Object.entries(val)) out[k] = escapeTree(v)
        return out
      }
      return val
    }

    async function mountAndRender(game, playerId, options = {}) {
      const { openPickerCategory = null, boardFocus = null, openEnemyId = null, rememberedSourceRef = null, uiLock = false, revealCard = null, selectedSeatId = playerId, extra = null, solo = true, topBarProps = {} } = options
      const errors = []
      const Host = defineComponent({
        name: 'SmokeHost',
        setup() {
          provide('solo', ref(solo))
          provide('spectate', ref(false))
          provide('processing', ref(false))
          provide('uiLock', ref(uiLock))
          provide('switchInvestigator', () => {})
          provide('selectedSeatPlayerId', ref(selectedSeatId))
          provide('scenarioHudActions', {
            openChaosBag: () => {},
            openEncounterDiscard: () => {},
            openSpectralDiscard: () => {},
            openVictory: () => {},
          })
          const highlightStore = provideBoardHighlight()
          if (boardFocus) highlightStore.setFocusedTargets(boardFocus.category, boardFocus.ids)
          const hubCtx = provideActionHub(() => game, () => playerId)
          const inv =
            Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId) ??
            Object.values(game.investigators ?? {})[0]
          if (rememberedSourceRef) {
            hubCtx.rememberActionSource(rememberedSourceRef)
          }
          if (openPickerCategory) {
            hubCtx.openCategoryPicker(openPickerCategory)
          }
          if (openEnemyId) hubCtx.openEnemyPicker(openEnemyId)
          return () =>
            h('div', { class: 'smoke-root' }, [
              extra ? extra() : null,
              h(FocusSurfaceBoundary, { name: 'ScenarioTopBar', resetKey: game.scenarioSteps }, () =>
                h(ScenarioTopBar, {
                  game,
                  scenario: game.scenario,
                  playerId,
                  ...topBarProps,
                }),
              ),
              inv
                ? h(FocusSurfaceBoundary, { name: 'BottomDeckDock', resetKey: game.scenarioSteps }, () =>
                    h(BottomDeckDock, { game, investigator: inv, playerId }),
                  )
                : null,
              h(FocusSurfaceBoundary, { name: 'InvestigatorHudDock', resetKey: game.scenarioSteps }, () =>
                h(InvestigatorHudDock, { game, playerId }),
              ),
              h(FocusSurfaceBoundary, { name: 'ActionCommandDock', resetKey: game.scenarioSteps }, () =>
                h(ActionCommandDock, { game, playerId, docked: true }),
              ),
              h(FocusSurfaceBoundary, { name: 'ActionPickerModal', resetKey: game.scenarioSteps }, () =>
                h(ActionPickerModal, { game, playerId }),
              ),
              h(FocusSurfaceBoundary, { name: 'DamageSoakModal', resetKey: game.scenarioSteps }, () =>
                h(DamageSoakModal, { game, playerId }),
              ),
              h(FocusSurfaceBoundary, { name: 'GenericChoiceModal', resetKey: game.scenarioSteps }, () =>
                h(GenericChoiceModal, { game, playerId }),
              ),
              h(FocusSurfaceBoundary, { name: 'AgendaActAdvanceSpotlight', resetKey: game.scenarioSteps }, () =>
                h(AgendaActAdvanceSpotlight, { game, playerId }),
              ),
              revealCard
                ? h(FocusSurfaceBoundary, { name: 'CardRevealFocusModal', resetKey: game.scenarioSteps }, () =>
                    h(CardRevealFocusModal, {
                      game,
                      playerId,
                      title: revealCard.title,
                      card: revealCard.card,
                    }),
                  )
                : null,
              h(FocusSurfaceBoundary, { name: 'TargetPromptBar', resetKey: game.scenarioSteps }, () =>
                h(TargetPromptBar, { game, playerId }),
              ),
              h(FocusSurfaceBoundary, { name: 'PhaseAndReactionDock', resetKey: game.scenarioSteps }, () =>
                h(PhaseAndReactionDock, { game, playerId }),
              ),
              game.skillTest
                ? h(FocusSurfaceBoundary, { name: 'SkillTestFocusModal', resetKey: game.scenarioSteps }, () =>
                    h(SkillTestFocusModal, {
                      game,
                      chaosBag: game.scenario.chaosBag,
                      skillTest: game.skillTest,
                      playerId,
                    }),
                  )
                : null,
              h(CharacterThreatCluster, {
                game,
                investigatorId: 'inv-1',
                playerId,
              }),
            ])
        },
      })

      const app = createSSRApp(Host)
      const pinia = createPinia()
      app.use(pinia)
      const dbCardsStore = useDbCardStore(pinia)
      const stubCards = [
        { code: '01159', name: '구울 하수인', text: '' },
        { code: '01006', name: '로랜드의 38구경 특제 권총', text: '[action] 탄약 1개 소비: 전투. 이번 공격에서 [combat] +1, 피해 +1.' },
        { code: '01036', name: '마음보다 물질', text: '빠름.' },
        { code: '01089', name: '배짱', text: '' },
        { code: '01111', name: '배우 휴게실', text: '관계자용.\n[action] <b>조사.</b> 당신은 이번 조사에서 +3 [intellect]을 얻습니다.' },
        { code: '01105', name: '이게 무슨 일이지?!', text: '' },
        { code: '01108', name: '갇혀버렸다', text: '' },
        {
          code: '01104',
          name: '회합',
          text: '쉬움 / 보통\n[skull]: -X. X 는 당신이 위치한 장소에 있는 [[구울]] 적의 수입니다.\n[cultist]: -1. 실패하면, 공포를 1 받습니다.',
          back_text: '어려움 / 전문가\n[skull]: -2.\n[cultist]: 다른 혼돈 토큰을 하나 더 공개합니다.',
        },
      ]
      dbCardsStore.dbCards = stubCards
      dbCardsStore.dbCardsIndex = new Map(stubCards.map((c) => [c.code, c]))
      dbCardsStore.loaded = true
      dbCardsStore.lang = 'ko'
      app.component('font-awesome-icon', defineComponent({ render: () => h('span') }))
      const koBase = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/base.json'), 'utf8')))
      const koGameBoardBase = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/gameBoard/base.json'), 'utf8')))
      const koGameBar = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/gameBoard/game_bar.json'), 'utf8')))
      const koLog = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/log.json'), 'utf8')))
      const koHud = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/gameBoard/hud.json'), 'utf8')))
      const koLabel = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/label.json'), 'utf8')))
      const koInvestigator = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/gameBoard/investigator.json'), 'utf8')))
      const koPhases = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/gameBoard/phases.json'), 'utf8')))
      const enHud = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/en/gameBoard/hud.json'), 'utf8')))
      const koCampaignNames = escapeTree(JSON.parse(readFileSync(resolve(process.cwd(), 'src/locales/ko/campaignNames.json'), 'utf8')))
      app.use(
        createI18n({
          legacy: false,
          locale: 'ko',
          fallbackLocale: 'en',
          missingWarn: false,
          fallbackWarn: false,
          messages: {
            ko: {
              ...koBase,
              ...koGameBoardBase,
              gameBar: koGameBar,
              log: koLog,
              investigator: koInvestigator,
              phase: koPhases,
              hud: koHud,
              label: koLabel,
              campaignNames: koCampaignNames,
              skillTestActions: {
                passSkillTest: '성공',
                failSkillTest: '실패',
              },
            },
            en: {
              hud: enHud,
            },
          },
        }),
      )
      app.directive('tooltip', {})
      app.provide('solo', ref(solo))
      app.provide('switchInvestigator', () => {})
      app.provide('skipAllTriggers', () => {})
      app.provide('skipAllAvailable', ref(true))
      app.provide('skipAllInProgress', ref(false))
      app.provide('choosePaymentAmounts', () => {})
      app.provide('chooseAmounts', () => {})
      app.config.errorHandler = (err) => {
        errors.push(err)
      }

      const boundaryErrors = []
      const origConsoleError = console.error
      console.error = (...args) => {
        if (String(args[0] ?? '').includes('[FocusSurfaceBoundary:')) {
          const detail = args
            .map((a) => (a instanceof Error ? a.stack : String(a)))
            .join(' ')
          boundaryErrors.push(detail)
        } else {
          origConsoleError(...args)
        }
      }
      const ctx = {}
      let html = ''
      try {
        html = await renderToString(app, ctx)
      } finally {
        console.error = origConsoleError
      }
      const teleportHtml = ctx.teleports?.body ?? ''
      const combined = `${html}\n${teleportHtml}`
      assert.equal(
        boundaryErrors.length,
        0,
        `FocusSurfaceBoundary caught runtime error(s):\n${boundaryErrors.join('\n')}`,
      )
      assert.equal(
        errors.length,
        0,
        `Unexpected Vue runtime error(s): ${errors.map((e) => (e instanceof Error ? e.stack : String(e))).join('\n')}`,
      )
      assert.equal(
        combined.includes('surface-error-fallback'),
        false,
        `FocusSurfaceBoundary caught a render error:\n${combined}`,
      )
      // Asset paths (e.g. /img/arkham/investigator.png) are not keys.
      const rawI18nKeyMatch = combined.match(/(?<![/\w])(?:hud|label|gameUi|investigator|scenario|slot|token|log)\.(?!png\b|jpg\b|svg\b|webp\b)[A-Za-z0-9_.]+/)
      assert.equal(
        rawI18nKeyMatch,
        null,
        `Rendered HTML leaked raw untranslated i18n key: ${rawI18nKeyMatch?.[0]}`,
      )
      return { html, teleportHtml, combined, teleports: ctx.teleports ?? {} }
    }

    await t.test('Action window + ActionPickerModal open + CharacterThreatCluster', async () => {
      const game = makeRichGame({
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
                    actions: { tag: 'SingleAction', contents: 'Fight' },
                    skillTypes: null,
                    cost: { tag: 'ActionCost', contents: 1 },
                  },
                  source: { sourceTag: 'OtherSource', tag: 'EnemySource', contents: 'enemy-ghoul' },
                  cardCode: 'c01159',
                  tooltip: null,
                  displayAs: null,
                  index: 100,
                  target: null,
                  basic: true,
                },
              },
              {
                tag: 'AbilityLabel',
                investigatorId: 'inv-1',
                windows: [],
                ability: {
                  type: {
                    tag: 'ActionAbility',
                    actions: { tag: 'SingleAction', contents: 'Fight' },
                    skillTypes: null,
                    cost: { tag: 'ActionCost', contents: 1 },
                  },
                  source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-pistol' },
                  cardCode: 'c01006',
                  tooltip: null,
                  displayAs: null,
                  index: 1,
                  target: null,
                  basic: false,
                },
              },
              { tag: 'EndTurnButton', investigatorId: 'inv-1' },
            ],
          },
        },
      })

      const { html, teleportHtml } = await mountAndRender(game, PLAYER_1, {
        openPickerCategory: 'fight',
      })
      assert.ok(html.includes('investigator-hud-dock'), 'InvestigatorHudDock should render')
      assert.ok(html.includes('hud-slots-grid'), 'InvestigatorHudDock should render equipment slot mini-grid')
      assert.ok(html.includes('data-image-id="01006"'), 'Equipment slot cell should pass cardArt ID for CardOverlay')
      assert.ok(html.includes('hud-threats-section'), 'InvestigatorHudDock should render Active Threats strip')
      // The attack is its two tokens, each with its number (HudCardTile's attack meters).
      assert.match(
        html,
        /hud-slot-cell__attack[\s\S]*?damage-token\.png[^>]*>1<[\s\S]*?horror-token\.png[^>]*>1</,
        'Threat strip should label enemy attack damage/horror clearly',
      )
      assert.ok(html.includes('action-command-dock--docked'), 'ActionCommandDock should render in docked mode')
      assert.ok(html.includes('character-threat-cluster'), 'CharacterThreatCluster should render')
      assert.ok(teleportHtml.includes('action-picker-backdrop'), 'ActionPickerModal should teleport to body')
      assert.ok(teleportHtml.includes('parchment-footer'), 'ActionPickerModal should use div.parchment-footer')
      assert.equal(teleportHtml.includes('<footer'), false, 'ActionPickerModal must not emit <footer>')
      // P3 #4 regression: [action] / [combat] tokens must be formatted into icons, not leaked raw
      assert.equal(teleportHtml.includes('[action]'), false, 'Card text [action] token must be formatted')
      assert.equal(teleportHtml.includes('[combat]'), false, 'Card text [combat] token must be formatted')
      // P1 #1 regression: weapon fight must indicate card bonus rather than plain unarmed damage
      assert.ok(teleportHtml.includes('(+카드 효과)'), 'Weapon Fight row should indicate card bonus')
    })

    await t.test('Fight focus: the enemy picker replaces the "choose an enemy" tab', async () => {
      const basicFight = {
        tag: 'AbilityLabel',
        investigatorId: 'inv-1',
        windows: [],
        ability: {
          type: { tag: 'ActionAbility', actions: { tag: 'SingleAction', contents: 'Fight' }, skillTypes: null, cost: { tag: 'ActionCost', contents: 1 } },
          source: { sourceTag: 'OtherSource', tag: 'EnemySource', contents: 'enemy-ghoul' },
          cardCode: 'c01159', tooltip: null, displayAs: null, index: 100, target: null, basic: true,
        },
      }
      const game = makeRichGame({ question: { [PLAYER_1]: { tag: 'ChooseOne', choices: [basicFight, { tag: 'EndTurnButton', investigatorId: 'inv-1' }] } } })
      const boardFocus = { category: 'fight', ids: ['enemy-ghoul'] }
      // Round 41: the dock's Fight lights the enemies and shows the tab...
      const focusOnly = await mountAndRender(game, PLAYER_1, { boardFocus })
      assert.ok(focusOnly.combined.includes('target-focus-tab'), 'fight focus shows its tab')
      // ...and clicking the enemy opened its attack list on top of the still-open tab.
      const picked = await mountAndRender(game, PLAYER_1, { boardFocus, openEnemyId: 'enemy-ghoul' })
      assert.ok(picked.teleportHtml.includes('action-picker-backdrop'), 'the enemy picker opens')
      assert.equal(picked.combined.includes('target-focus-tab'), false, 'the tab steps aside for the picker')
    })

    await t.test('SkillTestFastWindow1 (exact P0 TDZ regression test: Fast play + SkipTriggers)', async () => {
      const game = makeRichGame({
        activeInvestigatorId: 'inv-2',
        activePlayerId: PLAYER_2,
        skillTest: makeSkillTest({ step: 'SkillTestFastWindow1' }),
        question: {
          [PLAYER_2]: {
            tag: 'ChooseOne',
            isWindow: true,
            choices: [
              {
                tag: 'TargetLabel',
                target: { tag: 'CardIdTarget', contents: 'card-mind-over-matter' },
                messages: [{ tag: 'InitiatePlayCardWithWindows' }],
              },
              { tag: 'SkipTriggersButton', investigatorId: 'inv-2' },
            ],
          },
        },
      })

      const { html, teleportHtml } = await mountAndRender(game, PLAYER_2)
      assert.ok(teleportHtml.includes('skill-test-focus-wrapper'), 'SkillTestFocusModal should render in body teleport')
      assert.equal(teleportHtml.includes('<footer'), false, 'SkillTestFocusModal must not emit <footer>')
      assert.equal(
        teleportHtml.includes('st-commit-hand-box'),
        false,
        'Fast play InitiatePlayCardWithWindows must NOT appear in skill-test commit tray',
      )
      assert.ok(teleportHtml.includes('st-reaction-box'), 'SkillTestFocusModal should render Fast play + SkipTriggers inside modal')
      assert.ok(teleportHtml.includes('st-skip-btn'), 'SkipTriggers button should be rendered inside SkillTestFocusModal')
      assert.equal(
        html.includes('reaction-stack-panel'),
        false,
        'PhaseAndReactionDock must suppress duplicate reaction-stack-panel while SkillTestFocusModal owns triggers',
      )
    })

    await t.test('SkillTest CommitCardsFromHandToSkillTestStep + StartSkillTestButton', async () => {
      const game = makeRichGame({
        skillTest: makeSkillTest({ investigator: 'inv-1', step: 'CommitCardsFromHandToSkillTestStep' }),
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'StartSkillTestButton', investigatorId: 'inv-1' },
              {
                tag: 'TargetLabel',
                target: { tag: 'CardIdTarget', contents: 'card-guts' },
                messages: [{ tag: 'SkillTestMessage', contents: { tag: 'SkillTestCommitCard_', contents: [] } }],
              },
            ],
          },
        },
      })

      const { teleportHtml } = await mountAndRender(game, PLAYER_1)
      assert.ok(teleportHtml.includes('st-footer'), 'SkillTestFocusModal should render st-footer')
      assert.ok(teleportHtml.includes('st-commit-hand-list'), 'SkillTestFocusModal should render commit tray')
      // P2-1 regression: Daisy has no question in game.question, so no dead teammate switch button
      assert.equal(
        teleportHtml.includes('st-support-btn'),
        false,
        'Teammates without pending questions must not appear as switch buttons',
      )
    })

    await t.test('An unresolved target inside a skill test is shown by the test alone, not also by TargetPromptBar', async () => {
      const game = makeRichGame({
        skillTest: makeSkillTest({ investigator: 'inv-1', step: 'CommitCardsFromHandToSkillTestStep' }),
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'StartSkillTestButton', investigatorId: 'inv-1' },
              { tag: 'TargetLabel', target: { tag: 'SomeFutureTarget', contents: 'x' }, messages: [] },
            ],
          },
        },
      })
      const { combined: html, teleportHtml } = await mountAndRender(game, PLAYER_1)
      assert.ok(teleportHtml.includes('st-footer'), 'SkillTestFocusModal owns the question')
      assert.equal(/target-prompt-(bar|stage)/.test(html), false, 'TargetPromptBar must not repeat the test\'s fallback choice')
    })

    await t.test('P2-2: Committed and hand cards share one commit grid; a committed card is its own uncommit, never duplicated', async () => {
      const game = makeRichGame({
        skillTest: makeSkillTest({
          investigator: 'inv-1',
          step: 'CommitCardsFromHandToSkillTestStep',
          committedCards: [
            { tag: 'PlayerCard', contents: { tag: 'CardContents', id: 'card-guts', cardCode: 'c01089' } },
          ],
        }),
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'StartSkillTestButton', investigatorId: 'inv-1' },
              {
                tag: 'TargetLabel',
                target: { tag: 'CardIdTarget', contents: 'card-guts' },
                messages: [{ tag: 'SkillTestMessage', contents: { tag: 'SkillTestUncommitCard_', contents: [] } }],
              },
              {
                tag: 'TargetLabel',
                target: { tag: 'CardIdTarget', contents: 'card-mind-over-matter' },
                messages: [{ tag: 'SkillTestMessage', contents: { tag: 'SkillTestCommitCard_', contents: [] } }],
              },
            ],
          },
        },
      })

      const { teleportHtml } = await mountAndRender(game, PLAYER_1)
      // Each slot's class list, whatever order the renderer writes it in.
      const slots = [...teleportHtml.matchAll(/class="([^"]*)"/g)]
        .map((m) => m[1].split(' '))
        .filter((classes) => classes.includes('st-commit-slot'))
      assert.equal(slots.length, 2, `one committed slot and one hand slot, no duplicate: ${JSON.stringify(slots)}`)
      assert.equal(
        slots.filter((c) => c.includes('st-commit-slot--removable') && c.includes('card-row-card')).length,
        1,
        'The committed card is checked and is itself the uncommit button',
      )
      assert.equal(slots.filter((c) => c.length === 1).length, 1, 'The hand card stays in the same grid, unchecked')
      assert.equal(teleportHtml.includes('st-commit-hand-box'), false, 'No separate hand box')
    })

    await t.test('SkillTest apply-results button (asked while the result is decided, ST.6)', async () => {
      const game = makeRichGame({
        skillTest: makeSkillTest({
          investigator: 'inv-1',
          step: 'DetermineSuccessOrFailureOfSkillTestStep',
          revealedChaosTokens: [{ id: 'tok-1', face: 'Zero', cancelled: false, ignored: false }],
          result: { tag: 'SucceededBy', contents: [0, 2] },
        }),
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [{ tag: 'SkillTestApplyResultsButton' }],
          },
        },
      })

      const { teleportHtml } = await mountAndRender(game, PLAYER_1)
      assert.ok(teleportHtml.includes('st-primary-btn'), 'Continue button should render while the result is decided')
    })

    await t.test('DamageSoakModal with EnemyAttackSource hides SkillTestFocusModal and renders clean title', async () => {
      const game = makeRichGame({
        skillTest: makeSkillTest({ investigator: 'inv-1', step: 'ApplySkillTestResultsStep' }),
        question: {
          [PLAYER_1]: {
            tag: 'QuestionWithSource',
            source: { sourceTag: 'OtherSource', tag: 'EnemyAttackSource', contents: 'enemy-ghoul' },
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
                  { tag: 'Done', label: 'Done' },
                ],
              },
            },
          },
        },
      })

      const { teleportHtml } = await mountAndRender(game, PLAYER_1)
      assert.ok(teleportHtml.includes('damage-soak-backdrop'), 'DamageSoakModal should teleport to body')
      assert.ok(teleportHtml.includes('soak-footer'), 'DamageSoakModal should use div.soak-footer')
      assert.equal(teleportHtml.includes('<footer'), false, 'DamageSoakModal must not emit <footer>')
      assert.equal(
        teleportHtml.includes('skill-test-focus-wrapper'),
        false,
        'SkillTestFocusModal must hide while DamageSoakModal owns focus',
      )
      assert.equal(
        teleportHtml.includes('enemy-ghoul —'),
        false,
        'DamageSoakModal header should not leak raw enemy UUID',
      )
    })

    await t.test('EnemyPhase ChooseOneAtATime renders contextual enemy attack order header in TargetPromptBar', async () => {
      const game = makeRichGame({
        phase: 'EnemyPhase',
        phaseStep: { tag: 'EnemyPhaseStep', contents: 'ResolveAttacksStep' },
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOneAtATime',
            choices: [
              {
                tag: 'TargetLabel',
                target: { tag: 'EnemyTarget', contents: 'enemy-ghoul' },
                messages: [{ tag: 'EnemyAttackMessage' }],
              },
            ],
          },
        },
      })

      const { combined: html } = await mountAndRender(game, PLAYER_1)
      assert.ok(/target-prompt-(bar|stage)/.test(html), 'TargetPromptBar should render')
      assert.ok(
        html.includes('공격을 해결할 적을 순서대로 선택하세요'),
        'TargetPromptBar should render contextual enemy attack order header',
      )
    })

    await t.test('P1/P2/P3: Weapon FightLabel target selection opens TargetPromptBar and defeated badge renders', async () => {
      const game = makeRichGame({
        inAction: true,
        question: {
          [PLAYER_1]: {
            tag: 'QuestionWithSource',
            source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-pistol' },
            tooltip: null,
            question: {
              tag: 'ChooseOne',
              choices: [{ tag: 'FightLabel', enemyId: 'enemy-ghoul' }],
            },
          },
        },
      })
      game.investigators['inv-2'].defeated = true
      game.investigators['inv-2'].eliminated = true

      const { combined: html } = await mountAndRender(game, PLAYER_1)
      assert.ok(/target-prompt-(bar|stage)/.test(html), 'TargetPromptBar should render for FightLabel target selection')
      assert.ok(
        html.includes('로랜드의 38구경 특제 권총 — 공격할 대상을 선택하세요'),
        'TargetPromptBar should include source weapon name in attack target prompt',
      )
      assert.ok(html.includes('전투 2'), 'TargetPromptBar chip should display enemy fight stat')
      assert.equal(
        html.includes('action-command-dock'),
        false,
        'ActionCommandDock should hide while TargetPromptBar owns target selection',
      )
      assert.equal(
        html.includes('hud-seats'),
        false,
        'InvestigatorHudDock must not render top switcher strip (unified into PlayerTabs)',
      )
    })

    await t.test('ScenarioTopBar badges an agenda forced ability from the hub trigger kind', async () => {
      const game = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              {
                tag: 'AbilityLabel',
                investigatorId: 'inv-1',
                windows: [],
                ability: {
                  type: { tag: 'ForcedAbility', window: null },
                  source: { sourceTag: 'OtherSource', tag: 'AgendaSource', contents: 'c01105' },
                  cardCode: 'c01105',
                  tooltip: null,
                  displayAs: null,
                  index: 1,
                },
              },
            ],
          },
        },
      })
      const { html } = await mountAndRender(game, PLAYER_1)
      assert.match(html, /stb-action-btn--forced[\s\S]*강제 격발/)
    })

    await t.test('ScenarioTopBar hangs an attached treachery under the agenda and rings it when asked about', async () => {
      const base = makeRichGame()
      const treachery = { id: 'tr-1', cardCode: 'c01163', placement: { tag: 'AttachedToAgenda', contents: 'c01105' }, tokens: {}, modifiers: [], sealedChaosTokens: [], cardsUnderneath: [], keys: [] }
      const game = makeRichGame({
        agendas: { c01105: { ...base.agendas.c01105, treacheries: ['tr-1'] } },
        treacheries: { 'tr-1': treachery },
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'TargetLabel', target: { tag: 'TreacheryTarget', contents: 'tr-1' }, messages: [] },
              { tag: 'Label', label: 'Something else', messages: [] },
            ],
          },
        },
      })
      const { html } = await mountAndRender(game, PLAYER_1)
      assert.match(html, /class="banner-hanger[^"]*banner-hanger--can-interact/, 'a strip whose card a question names should ring')
      assert.ok(html.includes('부착'), 'the strip says how the card hangs')
      assert.equal(html.includes('stb-meta-badge--warn'), false, 'no count badge for hanging cards')
    })

    await t.test('ScenarioTopBar opens the reference panel from its chip and keeps the drawer targets', async () => {
      const { html } = await mountAndRender(makeRichGame(), PLAYER_1)
      assert.ok(html.includes('id="scenario-reference-slot"'), 'the reference panel is a teleport target')
      assert.ok(html.includes('id="scenario-offmap-slot"'), 'the right side is a teleport target for off-map entities')
      assert.match(html, /<button[^>]*class="stb-scenario-chip/, 'the scenario chip is a button')
      assert.equal(html.includes('stb-util-btn--toggle'), false, 'no drawer toggle on desktop')
      assert.match(html, /class="stb-reference-panel"[^>]*style="display:none;?"/, 'the panel starts closed')

      const asked = await mountAndRender(makeRichGame(), PLAYER_1, { topBarProps: { referenceHasChoice: true, referenceAutoOpen: true } })
      assert.ok(asked.html.includes('stb-scenario-chip--can-interact'), 'a choice in the panel rings the chip')
      assert.doesNotMatch(asked.html, /class="stb-reference-panel"[^>]*style="display:none;?"/, 'the panel opens when every choice is in it')
    })

    await t.test('ScenarioTopBar names the campaign under the scenario, and nothing in a standalone game', async () => {
      const inCampaign = await mountAndRender(makeRichGame({ campaign: { id: '01', difficulty: 'Standard', currentCampaignMode: null } }), PLAYER_1)
      assert.match(inCampaign.html, /class="stb-scenario-campaign"[^>]*>광신도의 밤</, 'the campaign name shows under the scenario')
      const standalone = await mountAndRender(makeRichGame({ campaign: null }), PLAYER_1)
      assert.equal(standalone.html.includes('stb-scenario-campaign'), false, 'a standalone game shows no campaign')
    })

    await t.test('Phase 3-2B: ScenarioTopBar renders crisp art crops, icon doom meter, action arrow buttons, and Encounter counts', async () => {
      const game = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'TargetLabel', target: { tag: 'EncounterDeckTarget' }, messages: [] },
              { tag: 'TargetLabel', target: { tag: 'ActTarget', contents: 'c01108' }, messages: [] },
              {
                tag: 'AbilityLabel',
                investigatorId: 'inv-1',
                windows: [],
                ability: {
                  type: {
                    tag: 'ActionAbility',
                    actions: { tag: 'SingleAction', contents: 'Explore' },
                    skillTypes: null,
                    cost: { tag: 'ActionCost', contents: 1 },
                  },
                  source: { sourceTag: 'OtherSource', tag: 'AgendaSource', contents: 'c01105' },
                  cardCode: 'c01105',
                  tooltip: null,
                  displayAs: null,
                  index: 1,
                },
              },
            ],
          },
        },
      })

      const { html } = await mountAndRender(game, PLAYER_1)
      assert.ok(html.includes('scenario-top-bar'), 'ScenarioTopBar should render')
      assert.ok(html.includes('이게 무슨 일이지?!'), 'ScenarioTopBar should show localized Agenda name')
      assert.ok(html.includes('갇혀버렸다'), 'ScenarioTopBar should show localized Act name')
      assert.ok(html.includes('1 / 3'), 'ScenarioTopBar should show numeric doom progress without 파멸 prefix')
      assert.equal(html.includes('파멸 1/3'), false, 'ScenarioTopBar should omit noisy 파멸 text word')
      assert.ok(html.includes('stb-doom-icon'), 'ScenarioTopBar should render Doom icon inside meter')
      assert.ok(html.includes('stb-card-pill__thumb--left'), 'Unflipped Agenda should crop left illustration')
      assert.ok(html.includes('stb-card-pill__thumb--right'), 'Unflipped Act should crop right illustration')
      assert.ok(html.includes('stb-action-btn--action'), 'Agenda Explore ability should render prominent action button')
      assert.ok(html.includes('action-icon'), 'Agenda Explore button should include Arkham action arrow icon')
      assert.ok(html.includes('탐사'), 'Agenda Explore button should show localized 탐사 label')
      assert.ok(html.includes('data-image-id="01105"'), 'Agenda pill should wire CardOverlay data-image-id')
      assert.ok(html.includes('data-image-id="01108"'), 'Act pill should wire CardOverlay data-image-id')
      assert.ok(html.includes('data-sideways="true"'), 'Agenda/Act pills should declare sideways=true for CardOverlay')
      assert.equal(html.includes('stb-util-btn--actionable'), false, "The encounter deck lives in the hand's deck dock, not the top bar")
      assert.ok(html.includes('stb-card-pill--actionable'), 'Actionable Agenda/Act pills should highlight')
    })

    await t.test('P1 regression: hud.json placeholders never collide with reserved icon tokens and ActionPickerModal interpolates numbers', async () => {
      const pattern = iconPlaceholderPattern()
      for (const localeFile of ['src/locales/ko/gameBoard/hud.json', 'src/locales/en/gameBoard/hud.json']) {
        const json = JSON.parse(readFileSync(resolve(process.cwd(), localeFile), 'utf8'))
        const walk = (node, path) => {
          if (typeof node === 'string') {
            pattern.lastIndex = 0
            assert.equal(
              pattern.test(node),
              false,
              `${localeFile} key "${path}" contains a reserved icon placeholder that loadLocaleMessages escapes: ${node}`,
            )
          } else if (node && typeof node === 'object') {
            for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k)
          }
        }
        walk(json, '')
      }

      const game = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'FightLabel', enemyId: 'enemy-ghoul' },
              {
                tag: 'AbilityLabel',
                investigatorId: 'inv-1',
                windows: [],
                ability: {
                  type: {
                    tag: 'ActionAbility',
                    actions: { tag: 'SingleAction', contents: 'Fight' },
                    skillTypes: null,
                    cost: { tag: 'ActionCost', contents: 1 },
                  },
                  source: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-pistol' },
                  cardCode: 'c01006',
                  tooltip: null,
                  displayAs: null,
                  index: 1,
                  target: null,
                  basic: false,
                },
              },
              { tag: 'EndTurnButton', investigatorId: 'inv-1' },
            ],
          },
        },
      })

      const { teleportHtml } = await mountAndRender(game, PLAYER_1, { openPickerCategory: 'fight' })
      assert.ok(teleportHtml.includes('힘 4 vs 전투 2'), 'Basic fight row must interpolate skill value (힘 4)')
      assert.ok(
        teleportHtml.includes('기본 힘 4 (+카드 효과) vs 대상 전투 2'),
        'Untargeted weapon row must interpolate skill value (기본 힘 4)',
      )
      assert.equal(
        /\{(combat|agility|intellect|willpower|skillValue|fight|evade|range)\}/.test(teleportHtml),
        false,
        'Rendered ActionPickerModal must never contain raw uninterpolated placeholders',
      )
    })

    await t.test('Remembered weapon source survives ChooseOne[FightLabel] even when game.inAction is false', async () => {
      const game = makeRichGame({
        inAction: false,
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [{ tag: 'FightLabel', enemyId: 'enemy-ghoul' }],
          },
        },
      })

      const { combined: html } = await mountAndRender(game, PLAYER_1, {
        rememberedSourceRef: {
          kind: 'asset',
          id: 'asset-pistol',
          cardCode: 'c01006',
          label: '로랜드의 38구경 특제 권총',
        },
      })
      assert.ok(/target-prompt-(bar|stage)/.test(html), 'TargetPromptBar should render for ChooseOne[FightLabel]')
      assert.ok(
        html.includes('로랜드의 38구경 특제 권총 — 공격할 대상을 선택하세요'),
        'TargetPromptBar must keep remembered weapon name even when game.inAction is false',
      )
    })

    await t.test('Phase 3-3A: GenericChoiceModal renders Label/Skill/Card/Done prompts without TargetPromptBar overlap', async () => {
      const game = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'QuestionLabel',
            label: '방의 문을 여시겠습니까?',
            cards: ['c01006'],
            question: {
              tag: 'ChooseOne',
              choices: [
                { tag: 'Label', label: '문을 연다' },
                { tag: 'SkillLabel', skillType: 'SkillCombat' },
                { tag: 'CardLabel', cardCode: 'c01089', flippable: false },
                { tag: 'Done', label: '취소' },
              ],
            },
          },
        },
      })

      const { combined: html, teleportHtml } = await mountAndRender(game, PLAYER_1)
      assert.ok(teleportHtml.includes('gc-backdrop'), 'GenericChoiceModal should teleport to body')
      assert.ok(teleportHtml.includes('방의 문을 여시겠습니까?'), 'GenericChoiceModal should render QuestionLabel prompt')
      assert.ok(teleportHtml.includes('문을 연다'), 'GenericChoiceModal should render Label button')
      assert.ok(teleportHtml.includes('iconSkillCombat'), 'GenericChoiceModal should render SkillLabel icon')
      assert.ok(teleportHtml.includes('배짱'), 'GenericChoiceModal should render CardLabel tile')
      assert.ok(teleportHtml.includes('gc-footer'), 'GenericChoiceModal should render Done in div.gc-footer')
      assert.equal(teleportHtml.includes('<footer'), false, 'GenericChoiceModal must never emit <footer>')
      assert.equal(/target-prompt-(bar|stage)/.test(html), false, 'TargetPromptBar must hide while GenericChoiceModal owns focus')
    })

    await t.test("The chaos symbol reference stays in the hand's deck dock; SkillTestFocusModal shows only drawn faces, so none before the draw", async () => {
      const game = makeRichGame({
        skillTest: makeSkillTest({
          investigator: 'inv-1',
          step: 'CommitCardsFromHandToSkillTestStep',
          revealedChaosTokens: [],
          resolvedChaosTokens: [],
        }),
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [{ tag: 'StartSkillTestButton', investigatorId: 'inv-1' }],
          },
        },
      })

      const { html, teleportHtml } = await mountAndRender(game, PLAYER_1)
      assert.ok(html.includes('bdd-symbol-strip'), "The hand's deck dock should render always-visible symbol token chips")
      assert.ok(html.includes('×2'), 'The symbol strip should show Skull count ×2')
      assert.equal(
        teleportHtml.includes('st-token-effects'),
        false,
        'SkillTestFocusModal shows a symbol effect only once its token is drawn',
      )
    })

    await t.test('P2 Mulligan renders non-blocking TargetPromptBar with redraw count, and PortraitLabel promotes question to title', async () => {
      const mulliganGame = makeRichGame({
        inSetup: true,
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              { tag: 'Label', label: 'doneWithMulligan', messages: [{ tag: 'FinishedWithMulligan', contents: 'inv-1' }] },
              { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'card-guts' }, messages: [{ tag: 'DiscardCard' }] },
            ],
          },
        },
      })
      mulliganGame.investigators['inv-1'].discard = [{ id: 'disc-1', cardCode: 'c01036' }]

      const { combined: html, teleportHtml } = await mountAndRender(mulliganGame, PLAYER_1)
      assert.ok(/target-prompt-(bar|stage)/.test(html), 'Mulligan should render non-blocking TargetPromptBar')
      assert.ok(html.includes('멀리건 — 다시 뽑을 카드를 손에서 선택하세요'), 'Mulligan bar should show contextual header')
      assert.equal(
        html.includes('다시 뽑을 카드 1장'),
        false,
        'Pre-existing discard pile cards must NOT be miscounted as mulligan redraws on entry',
      )
      assert.equal(teleportHtml.includes('gc-backdrop'), false, 'Mulligan must NOT open blocking GenericChoiceModal backdrop')

      const leadGame = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'QuestionLabel',
            label: '대표 조사자를 선택하세요',
            cards: [],
            question: {
              tag: 'ChooseOne',
              choices: [
                { tag: 'PortraitLabel', investigatorId: 'inv-1' },
                { tag: 'PortraitLabel', investigatorId: 'inv-2' },
              ],
            },
          },
        },
      })
      const leadRes = await mountAndRender(leadGame, PLAYER_1)
      assert.ok(
        leadRes.teleportHtml.includes('fs-title') &&
          leadRes.teleportHtml.includes('>대표 조사자를 선택하세요</h2>'),
        'GenericChoiceModal should promote prompt label directly into the modal heading',
      )
      assert.equal(
        leadRes.teleportHtml.includes('gc-prompt-body'),
        false,
        'GenericChoiceModal should not duplicate promoted heading in gc-prompt-body',
      )
    })

    await t.test('InvestigatorHudDock renders unified 2-column slotted + slotless assets, merges two-handed/two-arcane slots, and compresses empty slots into chips', async () => {
      const game = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [],
          },
        },
      })
      game.investigators['inv-1'].slots = [
        { tag: 'HandSlot', empty: false, assets: ['asset-bat'] },
        { tag: 'HandSlot', empty: false, assets: ['asset-bat'] },
        { tag: 'ArcaneSlot', empty: true, assets: [] },
        { tag: 'ArcaneSlot', empty: true, assets: [] },
        { tag: 'AllySlot', empty: false, assets: ['asset-ally'] },
        { tag: 'HeadSlot', empty: true, assets: [] },
      ]
      game.investigators['inv-1'].assets = ['asset-bat', 'asset-ally', 'asset-slotless']
      game.assets['asset-bat'] = {
        id: 'asset-bat',
        cardCode: 'c01074',
        cardId: 'card-bat',
        owner: 'inv-1',
        controller: 'inv-1',
        slots: ['HandSlot', 'HandSlot'],
        exhausted: false,
        tokens: {},
        health: null,
        sanity: null,
        modifiedHealth: null,
        modifiedSanity: null,
        assignedHealthDamage: 0,
        assignedSanityDamage: 0,
      }
      game.assets['asset-ally'] = {
        id: 'asset-ally',
        cardCode: 'c01048',
        cardId: 'card-ally',
        owner: 'inv-1',
        controller: 'inv-1',
        slots: ['AllySlot'],
        exhausted: false,
        tokens: {},
        health: 2,
        sanity: 2,
        modifiedHealth: 2,
        modifiedSanity: 2,
        assignedHealthDamage: 0,
        assignedSanityDamage: 0,
      }
      game.assets['asset-slotless'] = {
        id: 'asset-slotless',
        cardCode: 'c01025',
        cardId: 'card-slotless',
        owner: 'inv-1',
        controller: 'inv-1',
        slots: [],
        exhausted: false,
        tokens: { Resource: 2 },
        health: null,
        sanity: null,
        modifiedHealth: null,
        modifiedSanity: null,
        assignedHealthDamage: 0,
        assignedSanityDamage: 0,
      }
      game.investigators['inv-1'].treacheries = ['tr-1']
      game.treacheries = {
        'tr-1': {
          id: 'tr-1',
          cardId: 'card-tr-1',
          cardCode: 'c01015',
          tokens: {},
          drawnBy: 'inv-1',
          peril: false,
          placement: { tag: 'InThreatArea', contents: 'inv-1' },
          sealedChaosTokens: [],
          exhausted: false,
          treacheries: [],
          modifiers: [],
        },
      }
      game.investigators['inv-1'].deck = [
        { tag: 'CardContents', id: 'deck-c1', cardCode: 'c01025', facedown: true },
        { tag: 'CardContents', id: 'deck-c2', cardCode: 'c01006', facedown: true },
      ]
      game.investigators['inv-1'].deckSize = 2

      const { html } = await mountAndRender(game, PLAYER_1)
      // Two-handed asset must be deduplicated into a single span-2 card with double-hand icon
      const batMatches = html.match(/data-image-id="01074"/g) ?? []
      assert.equal(batMatches.length, 1, 'Two-handed asset must not duplicate across two cells')
      assert.ok(html.includes('hud-slot-cell--span2'), 'Two-handed asset should span 2 grid columns')
      assert.ok(html.includes('slots/double-hand.webp'), 'Two-handed asset should use double-hand slot icon')
      assert.ok(html.includes('양손'), 'Two-handed asset should display localized double-hand tag')
      // Slotless asset uses unified 2-column grid under plain "자산" heading with no "비슬롯" badge
      assert.equal(html.includes('hud-slotless-list'), false, 'Separate slotless list should be removed')
      assert.equal(html.includes('비슬롯'), false, 'Non-slot badge and count should be omitted')
      assert.ok(html.includes('hud-section-head--assets'), 'Non-slot assets should use dedicated 자산 section heading')
      assert.ok(html.includes('>자산<'), 'Non-slot section heading should read 자산')
      assert.ok(html.includes('hud-slot-cell--slotless'), 'Non-slot asset should render inside unified 2-column grid')
      assert.ok(html.includes('data-image-id="01025"'), 'Non-slot asset card should wire CardOverlay data-image-id')
      // Empty slots must render as compact chips with grouped counts and head.png
      assert.ok(html.includes('hud-empty-slots'), 'Empty slots should render in compact chip bar')
      assert.ok(html.includes('hud-empty-chip'), 'Each empty slot group should render as a compact chip')
      assert.ok(html.includes('×2'), 'Two empty arcane slots should group into ×2 chip')
      assert.ok(html.includes('slots/head.webp'), 'HeadSlot should use dedicated head icon')
      // Exact visual order: slotted assets -> compact empty slot chips -> 자산 heading -> slotless assets
      const slottedIdx = html.indexOf('data-image-id="01074"')
      const emptyChipsIdx = html.indexOf('hud-empty-slots')
      const assetsHeadIdx = html.indexOf('hud-section-head--assets')
      const slotlessIdx = html.indexOf('data-image-id="01025"')
      assert.ok(
        slottedIdx !== -1 && emptyChipsIdx !== -1 && assetsHeadIdx !== -1 && slotlessIdx !== -1 &&
          slottedIdx < emptyChipsIdx && emptyChipsIdx < assetsHeadIdx && assetsHeadIdx < slotlessIdx,
        `Expected slotted (${slottedIdx}) < emptyChips (${emptyChipsIdx}) < assetsHead (${assetsHeadIdx}) < slotless (${slotlessIdx})`,
      )
      // Engaged enemies & threat treacheries must match the 1-column full-bleed art card tone
      assert.ok(
        html.includes('hud-slot-cell--span2') && html.includes('hud-threat-card--treachery'),
        'Threat treacheries should render in 1-column full-bleed art card style',
      )
      assert.ok(html.includes('data-image-id="01015"'), 'Threat treachery card should render with CardOverlay art ID')
      // The deck's list is the deck's own (Draw.vue: a press on the deck), not a HUD button.
      assert.equal(html.includes('hud-pile-btn--deck'), false, 'The HUD has no deck button')
      assert.equal(
        html.includes('hud-pile-btn--actionable'),
        false,
        'Deck button should not act as a Draw trigger button',
      )
    })

    await t.test('P0 regression: uiLock hides SkillTestFocusModal during Revelation spotlight, and Wendy ST.3 reaction + discard cost render inside modal', async () => {
      // 1. Revelation spotlight active (`uiLock: true`) while skillTest exists -> modal must stay hidden
      const revelationTestGame = makeRichGame({
        skillTest: makeSkillTest({
          id: 'st-rev',
          investigator: 'inv-1',
          skills: ['SkillWillpower'],
          step: 'DetermineSkillOfTestStep',
          modifiedSkillValue: 3,
          modifiedDifficulty: 4,
          source: { sourceTag: 'OtherSource', tag: 'TreacherySource', contents: 'tr-1' },
          target: { tag: 'InvestigatorTarget', contents: 'inv-1' },
        }),
        question: { [PLAYER_1]: { tag: 'ChooseOne', choices: [] } },
      })
      const locked = await mountAndRender(revelationTestGame, PLAYER_1, { uiLock: true })
      assert.equal(
        locked.teleportHtml.includes('skill-test-focus-wrapper'),
        false,
        'SkillTestFocusModal must stay hidden while uiLock (Revelation/DrawSpotlight) is active',
      )

      // 2. Wendy Adams ST.3 chaos token reveal reaction window -> reaction + skip buttons render inside SkillTestFocusModal
      const wendyReactionGame = makeRichGame({
        skillTest: makeSkillTest({
          id: 'st-wendy',
          investigator: 'inv-1',
          skills: ['SkillAgility'],
          step: 'RevealChaosTokenStep',
          modifiedSkillValue: 4,
          modifiedDifficulty: 1,
          source: { sourceTag: 'OtherSource', tag: 'InvestigatorSource', contents: 'inv-1' },
          target: { tag: 'EnemyTarget', contents: 'enemy-ghoul' },
        }),
        // The drawn token is only focused while its reveal window is open.
        focusedChaosTokens: [{ id: 'tok-w', face: 'Skull', cancelled: false, ignored: false }],
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              {
                tag: 'AbilityLabel',
                investigatorId: 'inv-1',
                windows: [{ tag: 'RevealChaosToken' }],
                ability: {
                  type: { tag: 'ReactionAbility', cost: { tag: 'HandDiscardCost', contents: 1 } },
                  source: { sourceTag: 'OtherSource', tag: 'InvestigatorSource', contents: 'inv-1' },
                  cardCode: 'c01005',
                  tooltip: null,
                  displayAs: null,
                  index: 1,
                },
              },
              { tag: 'SkipTriggersButton', investigatorId: 'inv-1' },
            ],
          },
        },
      })
      const wendyReaction = await mountAndRender(wendyReactionGame, PLAYER_1)
      assert.ok(
        wendyReaction.teleportHtml.includes('st-reaction-box'),
        'SkillTestFocusModal should surface mid-test reaction panel directly inside modal',
      )
      assert.ok(
        wendyReaction.teleportHtml.includes('wide-tile--tone-reaction'),
        'Wendy reaction trigger should render as a prominent reaction button inside SkillTestFocusModal',
      )
      assert.ok(
        wendyReaction.teleportHtml.includes('st-skip-btn'),
        'SkipTriggersButton should render directly inside SkillTestFocusModal reaction panel',
      )
      assert.ok(
        wendyReaction.teleportHtml.includes('st-token-effects'),
        "The token in Wendy's reveal window shows its symbol effect while she decides",
      )

      // 3. Wendy Adams HandDiscardCost 1 #any after activating reaction (actual engine payload: ChooseN + PayCost)
      const wendyDiscardGame = makeRichGame({
        skillTest: makeSkillTest({
          id: 'st-wendy',
          investigator: 'inv-1',
          skills: ['SkillAgility'],
          step: 'RevealChaosTokenStep',
          modifiedSkillValue: 4,
          modifiedDifficulty: 1,
          source: { sourceTag: 'OtherSource', tag: 'InvestigatorSource', contents: 'inv-1' },
          target: { tag: 'EnemyTarget', contents: 'enemy-ghoul' },
        }),
        question: {
          [PLAYER_1]: {
            tag: 'ChooseN',
            amount: 1,
            choices: [
              {
                tag: 'TargetLabel',
                target: { tag: 'CardIdTarget', contents: 'card-guts' },
                messages: [{ tag: 'PayCost', contents: ['inv-1', 'card-guts'] }],
              },
            ],
          },
        },
      })
      const wendyDiscard = await mountAndRender(wendyDiscardGame, PLAYER_1)
      assert.ok(
        wendyDiscard.teleportHtml.includes('st-target-box'),
        'SkillTestFocusModal should surface mid-test discard/target prompt inside modal',
      )
      assert.ok(
        wendyDiscard.teleportHtml.includes('버릴 카드를 선택하세요'),
        'SkillTestFocusModal should display discard prompt header for PayCost + hand CardIdTarget',
      )
      assert.ok(
        wendyDiscard.teleportHtml.includes('wide-tile'),
        'Each discardable hand card should render as a clickable button inside SkillTestFocusModal',
      )
    })

    await t.test('AgendaActAdvanceSpotlight renders full-size landscape spotlight with Korean text and suppresses TargetPromptBar', async () => {
      const agendaGame = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              {
                tag: 'TargetLabel',
                target: { tag: 'AgendaTarget', contents: 'c01105' },
                messages: [{ tag: 'AdvanceAgendaBy', contents: ['c01105', 'AgendaAdvancedWithDoom'] }],
              },
            ],
          },
        },
      })
      agendaGame.agendas['c01105'].flipped = true
      agendaGame.agendas['c01105'].sequence = { step: 1, side: 'B' }

      const { combined: html, teleportHtml } = await mountAndRender(agendaGame, PLAYER_1)
      assert.ok(
        teleportHtml.includes('aas-backdrop--agenda'),
        'Flipped Agenda advance should open full-size AgendaActAdvanceSpotlight',
      )
      assert.ok(
        teleportHtml.includes('주요사건 진행') && teleportHtml.includes('주요사건 해결'),
        'Agenda spotlight should display Korean advance header and resolve button',
      )
      assert.ok(
        teleportHtml.includes('01105b'),
        'Agenda spotlight should render the flipped back card image (1b)',
      )
      assert.equal(
        /target-prompt-(bar|stage)/.test(html),
        false,
        'TargetPromptBar must NOT duplicate single-target Agenda advance while spotlight owns it',
      )

      const locked = await mountAndRender(agendaGame, PLAYER_1, { uiLock: true })
      assert.equal(
        locked.teleportHtml.includes('aas-backdrop--agenda'),
        false,
        'AgendaActAdvanceSpotlight must stay hidden while uiLock is active',
      )

      // Multiplayer: only the lead is asked, but every seat reads the same card.
      const otherSeat = await mountAndRender(agendaGame, PLAYER_2, { solo: false })
      assert.ok(
        otherSeat.teleportHtml.includes('aas-backdrop--agenda') && otherSeat.teleportHtml.includes('aas-waiting'),
        'A non-lead seat should see the advancing agenda read-only with a waiting note',
      )
      assert.equal(
        otherSeat.teleportHtml.includes('aas-resolve-btn'),
        false,
        'A non-lead seat must not get the resolve button',
      )
      const soloOther = await mountAndRender(agendaGame, PLAYER_2)
      assert.equal(
        soloOther.teleportHtml.includes('aas-waiting'),
        false,
        'Solo play switches seats instead of showing a read-only copy',
      )
    })

    await t.test('ST.7 result ordering is asked off the test screen, which steps aside while results apply', async () => {
      const orderGame = makeRichGame({
        skillTest: makeSkillTest({
          id: 'st-order-ui',
          investigator: 'inv-1',
          skills: ['SkillCombat'],
          step: 'ApplySkillTestResultsStep',
          modifiedSkillValue: 6,
          modifiedDifficulty: 0,
          target: { tag: 'EnemyTarget', contents: 'enemy-ghoul' },
        }),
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
                  { tag: 'Successful', contents: [['Fight', { tag: 'EnemyTarget', contents: 'enemy-ghoul' }]] },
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
      orderGame.enemies['enemy-ghoul'] = {
        id: 'enemy-ghoul',
        cardCode: 'c01161',
        cardId: 'card-ghoul',
        placement: { tag: 'InThreatArea', contents: 'inv-1' },
        exhausted: false,
        tokens: {},
        engagedInvestigators: ['inv-1'],
        fight: { tag: 'Fixed', contents: 3 },
        health: { tag: 'Fixed', contents: 3 },
        evade: { tag: 'Fixed', contents: 3 },
        modifiedFight: 3,
        modifiedHealth: 3,
        modifiedEvade: 3,
        healthDamage: 1,
        sanityDamage: 1,
        assignedDamage: 0,
      }

      const { teleportHtml } = await mountAndRender(orderGame, PLAYER_1)
      assert.equal(
        teleportHtml.includes('skill-test-focus-wrapper'),
        false,
        'The test screen steps aside once the test applies its results (ST.7)',
      )

    })

    await t.test('An apply-results button asked with no test open falls back to the choice modal', async () => {
      // Only the spec suite reaches this shape, but no question may be left undrawn.
      const game = makeRichGame({ question: { [PLAYER_1]: { tag: 'ChooseOne', choices: [{ tag: 'SkillTestApplyResultsButton' }] } } })
      game.removedFromPlay = []
      for (const i of Object.values(game.investigators)) { i.discard ??= []; i.cardsUnderneath ??= [] }
      for (const group of [game.assets, game.events, game.locations, game.acts]) {
        for (const e of Object.values(group ?? {})) e.cardsUnderneath ??= []
      }
      for (const k of ['discard', 'victoryDisplay', 'setAsideCards', 'cardsUnderScenarioReference', 'cardsUnderAgendaDeck', 'cardsUnderActDeck', 'cardsNextToAgendaDeck', 'cardsNextToActDeck', 'deckDiscards']) game.scenario[k] ??= []
      const { default: ChoiceModal } = await server.ssrLoadModule('/src/arkham/ux/components/ChoiceModal.vue')
      const { html, teleports } = await mountAndRender(game, PLAYER_1, { extra: () => h(ChoiceModal, { game, playerId: PLAYER_1 }) })
      assert.ok((html + Object.values(teleports).join('')).includes('계속 (결과 적용)'), 'The apply-results button is drawn somewhere')
    })

    await t.test("The card view tells a location's own investigate from the basic one by its text (배우 휴게실)", async () => {
      const game = makeRichGame({})
      const { default: CardSheet } = await server.ssrLoadModule('/src/arkham/ux/components/CardSheet.vue')
      const loc = { kind: 'location', id: 'l1', cardCode: 'c01111' }
      const base = { message: { tag: 'AbilityLabel' }, kind: 'action', actionCategory: 'investigate', actions: ['Investigate'], triggerKind: null, sourceRef: loc, targetRef: null, isFallback: false, highlightIds: [] }
      const choices = [
        { ...base, index: 0, isBasic: true, ability: { tooltip: null, basic: true } },
        { ...base, index: 1, isBasic: false, ability: { tooltip: null, basic: false } },
      ]
      const { teleportHtml } = await mountAndRender(game, PLAYER_1, { extra: () => h(CardSheet, { game, code: '01111', choices }) })
      // The basic row may carry its test hint (지능 vs 은신), never the card's own ability text.
      const desc = (i) => teleportHtml.match(new RegExp(`data-choice-index="${i}"[\\s\\S]*?card-sheet__action-desc"[^>]*>([\\s\\S]*?)</span>`))?.[1] ?? ''
      assert.ok(desc(1), 'The card’s own ability carries its text')
      assert.notEqual(desc(0), desc(1), 'The basic investigate never reads as the card’s own ability')
    })

    await t.test('A search asked while a test applies its results (Eureka!) shows its cards in the choice modal', async () => {
      const found = ['card-a', 'card-b', 'card-c']
      const eurekaGame = makeRichGame({
        skillTest: makeSkillTest({ id: 'st-eureka', investigator: 'inv-1', step: 'ApplySkillTestResultsStep' }),
        question: {
          [PLAYER_1]: {
            tag: 'ChooseN',
            amount: 1,
            choices: found.map((id) => ({
              tag: 'TargetLabel',
              target: { tag: 'CardIdTarget', contents: id },
              messages: [{ tag: 'DrawFocusedToHand', contents: ['inv-1', { tag: 'InvestigatorTarget', contents: 'inv-1' }, { tag: 'FromDeck' }, id] }],
            })),
          },
        },
      })
      // Fields Question.vue reads that the shared smoke game leaves out.
      eurekaGame.removedFromPlay = []
      for (const i of Object.values(eurekaGame.investigators)) { i.discard ??= []; i.cardsUnderneath ??= [] }
      for (const group of [eurekaGame.assets, eurekaGame.events, eurekaGame.locations, eurekaGame.acts]) {
        for (const e of Object.values(group ?? {})) e.cardsUnderneath ??= []
      }
      const s = eurekaGame.scenario
      for (const k of ['discard', 'victoryDisplay', 'setAsideCards', 'cardsUnderScenarioReference', 'cardsUnderAgendaDeck', 'cardsUnderActDeck', 'cardsNextToAgendaDeck', 'cardsNextToActDeck', 'deckDiscards']) s[k] ??= []
      eurekaGame.investigators['inv-1'].foundCards = {
        FromDeck: found.map((id) => ({ tag: 'PlayerCard', contents: { id, cardCode: 'c01088' } })),
      }

      // ChoiceModal is mounted by Player.vue, which this host leaves out.
      const { default: ChoiceModal } = await server.ssrLoadModule('/src/arkham/ux/components/ChoiceModal.vue')
      const { html, teleports } = await mountAndRender(eurekaGame, PLAYER_1, {
        extra: () => h(ChoiceModal, { game: eurekaGame, playerId: PLAYER_1 }),
      })
      // Draggable teleports to #modal.
      assert.ok((html + Object.values(teleports).join('')).includes('searched-cards'), 'The found cards are offered; no surface left them undrawn')
    })

    await t.test('BottomDeckDock renders chaos bag medallion, symbol reference strip, and 4-slot gothic deck/encounter tray', async () => {
      const dockGame = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              {
                tag: 'TargetLabel',
                target: { tag: 'EncounterDeckTarget' },
                messages: [],
              },
            ],
          },
        },
      })
      dockGame.scenario.hasEncounterDeck = true
      dockGame.scenario.encounterDeck = [
        { id: 'enc-1', cardCode: 'c01159', owner: null, mutated: null },
        { id: 'enc-2', cardCode: 'c01160', owner: null, mutated: null },
      ]
      dockGame.scenario.discard = []
      dockGame.scenario.victoryDisplay = [
        { tag: 'EncounterCard', contents: { id: 'vic-1', cardCode: 'c01116', owner: null, mutated: null } },
      ]
      dockGame.investigators['inv-1'].discard = []
      dockGame.investigators['inv-1'].deckSize = 18

      const { html } = await mountAndRender(dockGame, PLAYER_1)
      assert.ok(html.includes('bottom-deck-dock'), 'BottomDeckDock should render')
      assert.ok(html.includes('bdd-chaos-medallion'), 'Chaos Bag medallion button should render')
      assert.ok(html.includes('bdd-symbol-strip'), 'BottomDeckDock should surface quick chaos symbol reference chips')
      assert.ok(html.includes('bdd-victory-pill'), 'Victory pill should render when victory display has cards')
      assert.ok(html.includes('discard-empty-frame'), 'Empty player discard should render dashed placeholder frame')
      assert.match(
        html,
        /class="encounter-deck"[\s\S]*class="[^"]*can-interact/,
        'Dock should render the shared EncounterDeck, highlighted when EncounterDeckTarget is active',
      )
      assert.ok(html.includes('bdd-slot--empty'), 'Empty encounter discard slot should render dashed placeholder')
    })

    await t.test('InvestigatorHudDock portrait reads the hub, so an ability granted through a proxy still lights it', async () => {
      // Raw `source.contents === inv.id` misses a ProxySource; the hub's sourceRef unwraps it.
      const game = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [
              {
                tag: 'AbilityLabel',
                investigatorId: 'inv-1',
                windows: [],
                ability: {
                  type: { tag: 'FastAbility', cost: { tag: 'Free' } },
                  source: {
                    sourceTag: 'ProxySource',
                    tag: 'ProxySource',
                    source: { sourceTag: 'OtherSource', tag: 'InvestigatorSource', contents: 'inv-1' },
                    originalSource: { sourceTag: 'OtherSource', tag: 'AssetSource', contents: 'asset-pistol' },
                  },
                  cardCode: 'c01001',
                  tooltip: null,
                  displayAs: null,
                  index: 1,
                  target: null,
                  basic: false,
                },
              },
              { tag: 'EndTurnButton', investigatorId: 'inv-1' },
            ],
          },
        },
      })
      const { html } = await mountAndRender(game, PLAYER_1)
      assert.match(html, /class="hud-identity hud-identity--actionable"/)
    })

    await t.test('InvestigatorHudDock surfaces migrated attachments, resolving limbo cards, and special in-play items', async () => {
      const specialGame = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            choices: [],
          },
        },
      })
      specialGame.investigators['inv-1'].slots = [
        { tag: 'HandSlot', empty: false, assets: ['asset-host'] },
      ]
      specialGame.investigators['inv-1'].assets = ['asset-host']
      specialGame.investigators['inv-1'].events = ['ev-1']
      specialGame.assets['asset-host'] = {
        id: 'asset-host',
        cardCode: 'c01074',
        cardId: 'card-host',
        owner: 'inv-1',
        controller: 'inv-1',
        slots: ['HandSlot'],
        exhausted: false,
        tokens: {},
        health: null,
        sanity: null,
        modifiedHealth: null,
        modifiedSanity: null,
        assignedHealthDamage: 0,
        assignedSanityDamage: 0,
        treacheries: ['tr-attached'],
        events: [],
        enemies: [],
        assets: [],
        scarletKeys: [],
        keys: [],
        sealedChaosTokens: [],
        cardsUnderneath: [
          { tag: 'PlayerCard', contents: { id: 'under-1', cardCode: 'c01006', owner: 'inv-1', mutated: null } },
        ],
      }
      specialGame.treacheries = {
        'tr-attached': {
          id: 'tr-attached',
          cardId: 'card-tr-att',
          cardCode: 'c01015',
          tokens: {},
          drawnBy: 'inv-1',
          peril: false,
          placement: { tag: 'AttachedToAsset', contents: ['asset-host', null] },
          sealedChaosTokens: [],
          exhausted: false,
          treacheries: [],
          modifiers: [],
        },
        'tr-limbo': {
          id: 'tr-limbo',
          cardId: 'card-tr-limbo',
          cardCode: 'c01164',
          tokens: {},
          drawnBy: 'inv-1',
          peril: false,
          placement: { tag: 'Limbo' },
          sealedChaosTokens: [],
          exhausted: false,
          treacheries: [],
          modifiers: [],
        },
      }
      specialGame.events = {
        'ev-1': {
          id: 'ev-1',
          cardId: 'card-ev-1',
          cardCode: 'c01025',
          owner: 'inv-1',
          controller: 'inv-1',
          tokens: {},
          exhausted: false,
          placement: { tag: 'InPlayArea', contents: 'inv-1' },
        },
      }

      const { html } = await mountAndRender(specialGame, PLAYER_1)
      assert.ok(html.includes('hud-attach-strip'), 'Asset attachments should render in hud-attach-strip')
      assert.ok(html.includes('data-image-id="01015"'), 'Attached treachery chip should wire CardOverlay data-image-id')
      assert.ok(html.includes('아래 1'), 'Asset cardsUnderneath pile chip should show count')
      assert.ok(html.includes('hud-threat-card--resolving'), 'Limbo treachery should render in resolving style inside threats')
      assert.ok(html.includes('hud-specials-section'), 'In-play events should render in HUD special section')
      assert.ok(html.includes('특수 · 효과'), 'Special in-play section should display localized Korean heading')
    })

    await t.test('CardRevealFocusModal renders 2-column card + parchment rules panel with Korean dbCard text and live enemy stats', async () => {
      const revGame = makeRichGame()
      const enemyCard = {
        tag: 'EncounterCard',
        contents: {
          id: 'card-ghoul',
          cardCode: 'c01161',
          owner: null,
          mutated: null,
          flipped: false,
        },
      }
      // FocusStage teleports the reveal to body like every other focus stage.
      const { teleportHtml: html } = await mountAndRender(revGame, PLAYER_1, {
        revealCard: { title: '폭로', card: enemyCard },
      })
      assert.ok(html.includes('fs-column'), 'CardRevealFocusModal should render the rules column beside the card')
      assert.ok(html.includes('crf-card-flip'), 'CardRevealFocusModal should render flipping card pane')
      assert.ok(html.includes('폭로'), 'CardRevealFocusModal should display eyebrow context title')
      assert.ok(html.includes('crf-continue-btn') && html.includes('계속'), 'CardRevealFocusModal should render localized continue button')
      assert.equal(html.includes('<footer'), false, 'CardRevealFocusModal must never emit <footer> (conflicts with base.css global fixed footer)')
      assert.ok(html.includes('fs-dismiss'), 'CardRevealFocusModal should offer board-peek minimize button')
    })

    await t.test("CardRevealFocusModal shows another seat's revelation (GameCardOnly) with 계속 too", async () => {
      // Grasping Hands drawn by inv-2 (player-2), seen from player-1's seat.
      const revGame = makeRichGame()
      revGame.treacheries = {
        'tr-other': {
          id: 'tr-other', cardId: 'card-tr-other', cardCode: 'c01162', tokens: {}, drawnBy: 'inv-2', peril: false,
          placement: { tag: 'InThreatArea', contents: 'inv-2' }, sealedChaosTokens: [], exhausted: false, treacheries: [], modifiers: [],
        },
      }
      const card = { tag: 'EncounterCard', contents: { id: 'card-tr-other', cardCode: 'c01162', owner: null, mutated: null, flipped: false } }
      const { teleportHtml: html } = await mountAndRender(revGame, PLAYER_1, { revealCard: { title: 'Revelation', card } })
      assert.ok(html.includes('crf-continue-btn') && html.includes('계속'), "every seat closes its own copy of a reveal with 계속")
    })

    await t.test('Mid-test triggered Investigate action collapses SkillTestFocusModal to paused pill and surfaces ActionCommandDock + TargetPromptBar', async () => {
      const midTestGame = makeRichGame({
        inAction: true,
        skillTest: makeSkillTest({
          id: 'st-fight-outer',
          action: 'Fight',
          skills: ['SkillCombat'],
          // An "after you succeed" reaction (ST.6) taking an action: the test is still open.
          step: 'DetermineSuccessOrFailureOfSkillTestStep',
          result: { tag: 'SucceededBy', contents: ['NonAutomatic', 1] },
        }),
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
            ],
          },
        },
      })

      const { combined: html, teleportHtml } = await mountAndRender(midTestGame, PLAYER_1)
      assert.ok(
        teleportHtml.includes('minimized-pill--muted'),
        'SkillTestFocusModal should collapse into paused status pill during nested triggered action',
      )
      assert.ok(
        teleportHtml.includes('일시 보류 · 격발 행동 진행 중'),
        'Paused pill should explain in Korean that the outer skill test is paused for the triggered action',
      )
      assert.equal(
        teleportHtml.includes('skill-test-focus-wrapper'),
        false,
        'Full SkillTestFocusModal overlay must not obstruct the board during a nested triggered action',
      )
      assert.ok(
        html.includes('action-command-dock'),
        'Bottom-left ActionCommandDock must appear for mid-test triggered actions',
      )
      assert.ok(
        /target-prompt-(bar|stage)/.test(html),
        'TargetPromptBar must surface direct 1-click triggered action chips above the hand fan',
      )
      assert.ok(
        html.includes('격발된 행동 — 조사 방법을 선택하세요'),
        'TargetPromptBar should show clear Korean header for triggered investigate action',
      )
      assert.ok(
        html.includes('조사 · '),
        'TargetPromptBar should render direct 1-click Investigate chip for the location (동사 · 대상)',
      )
      assert.ok(
        html.includes('장막값 2 · 단서 2'),
        'TargetPromptBar Investigate chip should show location shroud and clues metadata',
      )
    })

    await t.test('Investigator switcher is unified in PlayerTabs (no HUD seat chips, viewingTeammate banner preserved, running light on the deciding seat & lead token in tabs)', async () => {
      const multiGame = makeRichGame({
        question: {
          [PLAYER_1]: {
            tag: 'ChooseOne',
            isPlayerWindow: true,
            choices: [{ tag: 'EndTurnButton', investigatorId: 'inv-1' }],
          },
        },
      })
      const { html } = await mountAndRender(multiGame, PLAYER_1, { selectedSeatId: PLAYER_2 })
      assert.equal(html.includes('hud-seats'), false, 'InvestigatorHudDock must not render top switcher chips')
      assert.equal(html.includes('hud-seat-pill'), false, 'InvestigatorHudDock must not render hud-seat-pill')
      assert.ok(html.includes('다른 조사자 상태 보는 중'), 'InvestigatorHudDock must keep viewingTeammate banner when viewing another seat')

      const { default: PlayerTabs } = await server.ssrLoadModule('/src/arkham/ux/components/PlayerTabs.vue')
      const tabsGame = {
        ...multiGame,
        leadInvestigatorId: 'inv-1',
        investigators: Object.fromEntries(
          Object.entries(multiGame.investigators).map(([id, inv]) => [
            id,
            { ...inv, decks: [], foundCards: {}, settings: { perCardSettings: {}, globalSettings: {} } },
          ]),
        ),
      }
      const { html: tabsHtml } = await mountAndRender(tabsGame, PLAYER_1, {
        extra: () =>
          h(PlayerTabs, {
            game: tabsGame,
            playerId: PLAYER_1,
            players: tabsGame.investigators,
            playerOrder: Object.keys(tabsGame.investigators),
            activePlayerId: 'inv-1',
            tarotCards: [],
          }),
      })
      assert.ok(tabsHtml.includes('tab-busy'), 'PlayerTabs must mark the seat with a question (running light)')
      assert.ok(tabsHtml.includes('tab--lead-player'), 'PlayerTabs must keep lead-investigator token')
    })

    await t.test('Every backend protocol fixture renders through the HUD without errors', async () => {
      const samples = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/protocol/samples.json'), 'utf8'))
      const { questionDecoder } = await server.ssrLoadModule('/src/arkham/types/Question.ts')
      const { fixtureEntries, rebindFixture } = await server.ssrLoadModule('/src/arkham/ux/components/debug/hudFixtures.ts')
      const failures = []
      for (const entry of fixtureEntries(samples)) {
        try {
          const question = await questionDecoder.decodePromise(rebindFixture(entry.question, makeRichGame(), PLAYER_1))
          await mountAndRender(makeRichGame({ question: { [PLAYER_1]: question } }), PLAYER_1)
        } catch (e) {
          failures.push(`${entry.name}: ${String(e?.message ?? e).split('\n').slice(0, 3).join(' | ')}`)
        }
      }
      assert.deepEqual(failures, [])
    })
  } finally {
    await server.close()
  }
})
