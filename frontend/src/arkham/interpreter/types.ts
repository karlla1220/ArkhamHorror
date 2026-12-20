import type { AgendaActAdvanceInfo } from './agendaActAdvance'
import type { Ability } from '@/arkham/types/Ability'
import type { Action } from '@/arkham/types/Action'
import type { Cost } from '@/arkham/types/Cost'
import type { Message, TokenType } from '@/arkham/types/Message'
import type { Question, QuestionType } from '@/arkham/types/Question'
import type { Source } from '@/arkham/types/Source'

import type { Face } from './entityFace'

export type EntityKind =
  | 'investigator'
  | 'enemy'
  | 'location'
  | 'asset'
  | 'event'
  | 'skill'
  | 'treachery'
  | 'act'
  | 'agenda'
  | 'story'
  | 'scarletKey'
  | 'concealed'
  | 'card'
  | 'chaosToken'
  | 'tarot'
  | 'scenario'
  | 'unknown'

export interface EntityRef {
  kind: EntityKind
  id: string
  cardCode: string | null
  cardId: string | null
  locationId: string | null
  engagedInvestigatorIds: string[]
  inPlay: boolean
  inHand: boolean
  isGhost: boolean
  /** The face the state shows (entityFace): its name, text and art follow it. */
  face: Face
}

export interface IndexedChoice {
  index: number
  message: Message
}

export interface QuestionEnvelope {
  rawQuestion: Question
  /** The question under its wrappers (QuestionLabel, PayCostQuestion, QuestionWithSource). */
  leaf: Question
  leafTag: QuestionType
  labels: string[]
  /** Asked of the lead investigator as the lead, by its header (leadOnlyQuestions). */
  isLeadChoice: boolean
  costs: Cost[]
  sources: Source[]
  tooltips: string[]
  promptCards: string[]
  isPlayerWindow: boolean
  isWindow: boolean
  indexedChoices: IndexedChoice[]
  /** For ChooseN / ChooseUpToN */
  selectionAmount: number | null
  /** True when this question is handled by a full-screen dedicated flow (deck/campaign setup). */
  isDedicatedScreen: boolean
  /** True when this question uses structured non-button controls (amounts/dropdown/supplies/destiny). */
  isStructuredPicker: boolean
}

/** What a choice is, read off its backend constructor (see README's kind table). */
export type ChoiceKind =
  /** A button of the action dock; `actionCategory` says which (end turn too). */
  | 'action'
  /** A triggered ability or a fast play; `triggerKind` says which. */
  | 'trigger'
  /** Passes a timing window: Skip Triggers, or Done in a window. */
  | 'skip'
  /** Draws the skill test's token (StartSkillTestButton); `sourceRef` is the investigator testing. */
  | 'startTest'
  /** Applies the skill test's results (SkillTestApplyResultsButton). */
  | 'applyResults'
  /** A card into the skill test. */
  | 'commit'
  /** A committed card taken back. */
  | 'uncommit'
  /** Damage or horror onto an investigator or asset. */
  | 'soak'
  /** A chip on the target bar. */
  | 'target'
  /** A button of the question's own screen; `isSkipOrDone` marks Done. */
  | 'option'
  /** Nothing above fits: shown as a plain button, never dropped. */
  | 'fallback'

/** The one surface that owns a seat's question (see README's surface table). */
export type Surface =
  /** Nothing asked of this seat. */
  | 'idle'
  /** The action dock and the board: a player window, or a triggered action. */
  | 'actions'
  /** A timing window's triggers, which hold the game until answered: the centre window
   *  (`TriggerFocusModal`). Those of an action window stay in the reaction dock (`actions`). */
  | 'triggers'
  /** Only forced abilities to resolve, one or several: the centre modal (`TriggerFocusModal`). */
  | 'forcedTriggers'
  | 'skillTest'
  | 'damageAssignment'
  | 'cardReveal'
  | 'structuredPicker'
  | 'dedicatedScreen'
  /** An agenda or act being resolved, on its spotlight (see `AgendaActSpotlight`). */
  | 'agendaAct'
  | 'targetPrompt'
  | 'genericChoice'

export type ActionCategory =
  | 'investigate'
  | 'move'
  | 'fight'
  | 'evade'
  | 'engage'
  | 'parley'
  | 'explore'
  | 'resign'
  | 'draw'
  | 'resource'
  | 'playCard'
  | 'cardAbility'
  | 'endTurn'

/** `constant`: an ability printed with no icon that the engine still offers as a choice, at a
 *  reaction's window (isConstantAbilityType): asked and muted as a reaction is, never called one. */
export type TriggerKind = 'forced' | 'reaction' | 'constant' | 'fast' | 'objective' | 'other'

export interface InterpretedChoice {
  index: number
  message: Message
  kind: ChoiceKind
  actionCategory: ActionCategory | null
  triggerKind: TriggerKind | null
  actions: Action[]
  ability: Ability | null
  sourceRef: EntityRef | null
  targetRef: EntityRef | null
  /** Highlight key(s) on the board (entity ids or card ids) linked to this choice. */
  highlightIds: string[]
  /** Window trigger reason(s) from AbilityLabel.windows, if present. */
  windowTags: string[]
  /** Raw or structured hint label for fallback/display before localization. */
  labelHint: string | null
  isBasic: boolean
  isSkipOrDone: boolean
  /** Ends this seat's mulligan: the choice runs FinishedWithMulligan. */
  finishesMulligan: boolean
  /** The token a (Auxiliary)ComponentLabel on an investigator or asset names; null otherwise. */
  tokenType: TokenType | null
  /** An AuxiliaryComponentLabel: the backend's second button on the same token (assign all the horror left). */
  auxiliary: boolean
  isFallback: boolean
  fallbackReason: string | null
}

export interface ReactionStackBuckets {
  forced: InterpretedChoice[]
  reactions: InterpretedChoice[]
  fasts: InterpretedChoice[]
  objectives: InterpretedChoice[]
  other: InterpretedChoice[]
  skipChoice: InterpretedChoice | null
  /** Derived trigger reason tags across items in the stack (e.g. EnemySpawns, DrawCard). */
  windowTags: string[]
}

export interface DamageAssignmentSummary {
  damage: number
  horror: number
  /** The enemy whose attack this assignment resolves (the question's EnemyAttackSource), if any. */
  attackerId: string | null
}

export interface SeatQuestionSummary {
  playerId: string
  investigatorId: string | null
  surface: Surface
  /** Its indexed choices; a structured picker (amounts, a dropdown) has none and counts 1. */
  choiceCount: number
  hasForced: boolean
  hasReaction: boolean
  hasFast: boolean
  isSkippable: boolean
  isCurrentPlayer: boolean
}

export interface ChoiceConservationReport {
  rawChoiceCount: number
  interpretedCount: number
  missingIndices: number[]
  fallbackIndices: number[]
  conserved: boolean
}

export interface AgendaActSpotlight {
  card: AgendaActAdvanceInfo
  /** The seat that presses it: the one asked to advance, or the lead for a back side's choice. */
  resolver: string
  /** Not this seat's to press: shown so the table reads it together. */
  readOnly: boolean
  /** The back side's choice put to the lead; [] for the advance itself (`card.choiceIndex`). */
  choices: InterpretedChoice[]
  /** The cards that choice is about (its QuestionLabel's labelCards: the card to add to a deck);
   * [] for the advance itself. */
  cards: string[]
  /** That choice's own label (a QuestionLabel's "$...label..." key or words); null for the advance. */
  prompt: string | null
}

export interface ActionHubViewModel {
  playerId: string
  investigatorId: string | null
  envelope: QuestionEnvelope | null
  /** The one surface that owns this seat's question (no stacked modals). */
  surface: Surface
  promptTitle: string | null
  promptSourceRef: EntityRef | null
  /** All interpreted choices in original backend index order (0..N-1). */
  allChoices: InterpretedChoice[]
  /** Damage and horror left to assign; set exactly when `surface` is 'damageAssignment'. */
  damageAssignment: DamageAssignmentSummary | null
  /** The agenda or act on the spotlight for this seat; set exactly when `surface` is 'agendaAct'. */
  agendaAct: AgendaActSpotlight | null
  /** All seats currently holding a question in game.question (for multi-hand / co-op awareness). */
  seatQuestions: SeatQuestionSummary[]
  /** Enemies attacking right now, the same for every seat: enemyAttackTargets while the attack
   *  resolves, then the attacker of any seat's damage assignment (the backend empties the targets first). */
  attackingEnemyIds: string[]
  /** Guarantees the Choice Conservation Law: every backend index 0..N-1 is accounted for. */
  conservation: ChoiceConservationReport
}
