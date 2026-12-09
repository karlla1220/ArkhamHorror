/* Audit list: engine questions the frontend shows to the whole party as the lead
 * investigator's choice (read-only on every other seat; see sharedLeadChoice).
 *
 * The engine does not say which questions it asks of the lead *as the lead*. These
 * are the ones it asks under a header only the lead is ever asked under, so the
 * question itself tells. Listed with where the engine asks each.
 *
 * tests/leadOnlyQuestions.test.mjs checks this list against the engine source: every
 * entry is still asked of the lead under its header, and no new lead-only header has
 * appeared unreviewed. Run it after every pull of backend changes from official/main. */

export interface LeadOnlyQuestion {
  header: string
  /** Under backend/arkham-api/library/. */
  engineFile: string
  /** The engine message whose handling asks it. */
  asked: string
  why: string
}

export const LEAD_ONLY_QUESTIONS: readonly LeadOnlyQuestion[] = [
  {
    header: '$label.chooseNextInTurnOrder',
    engineFile: 'Arkham/Game/Runner.hs',
    asked: 'ChoosePlayerOrder',
    why: 'Setting the turn order at setup; the lead orders the table.',
  },
  {
    header: '$label.choosePlayerToTakeTurn',
    engineFile: 'Arkham/Game/Runner.hs',
    asked: 'ChooseTurnPlayer',
    why: 'Who takes the next turn each round; asked of the lead.',
  },
  {
    header: '$label.chooseTarotReadingType',
    engineFile: 'Arkham/Game/Runner.hs',
    asked: 'PerformTarotReading',
    why: 'The tarot reading type for the scenario; asked of the lead.',
  },
]

export const LEAD_ONLY_HEADERS: ReadonlySet<string> = new Set(LEAD_ONLY_QUESTIONS.map((q) => q.header))
