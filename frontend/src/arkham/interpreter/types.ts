import type { AgendaActAdvanceInfo } from './agendaActAdvance'
import type { Ability } from '@/arkham/types/Ability'
import type { Action } from '@/arkham/types/Action'
import type { Cost } from '@/arkham/types/Cost'
import type { Message } from '@/arkham/types/Message'
import type { Question, QuestionType } from '@/arkham/types/Question'
import type { Source } from '@/arkham/types/Source'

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
}

export interface IndexedChoice {
  index: number
  message: Message
}

export interface QuestionEnvelope {
  rawQuestion: Question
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

export type WindowKind =
  | 'idle'
  | 'action'
  | 'reaction'
  | 'fast'
  | 'forced'
  | 'skillTest'
  | 'damageAssignment'
  | 'cardReveal'
  | 'targeting'
  | 'prompt'
  | 'dedicatedScreen'

export type PresentationSlot =
  | 'actionDock'
  | 'reactionStack'
  | 'focusStage'
  | 'targetPrompt'
  | 'handFan'
  | 'fallback'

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

export type TriggerKind = 'forced' | 'reaction' | 'fast' | 'objective' | 'other'

export type FocusMode =
  | 'none'
  | 'skillTest'
  | 'damageAssignment'
  | 'cardReveal'
  | 'structuredPicker'
  | 'targetPrompt'
  | 'genericChoice'
  | 'dedicatedScreen'
  /** An agenda or act being resolved, on its spotlight (see `AgendaActSpotlight`). */
  | 'agendaAct'

export interface InterpretedChoice {
  index: number
  message: Message
  primarySlot: PresentationSlot
  /** Secondary slots where this choice is also mirrored (e.g. hand card playable from both HandFan and ActionDock). */
  secondarySlots: PresentationSlot[]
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
  isFallback: boolean
  fallbackReason: string | null
}

export interface ActionDockBuckets {
  investigate: InterpretedChoice[]
  move: InterpretedChoice[]
  fight: InterpretedChoice[]
  evade: InterpretedChoice[]
  engage: InterpretedChoice[]
  parley: InterpretedChoice[]
  explore: InterpretedChoice[]
  resign: InterpretedChoice[]
  draw: InterpretedChoice[]
  resource: InterpretedChoice[]
  playCard: InterpretedChoice[]
  cardAbility: InterpretedChoice[]
  endTurn: InterpretedChoice | null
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
  choices: InterpretedChoice[]
  doneChoice: InterpretedChoice | null
}

export interface SeatQuestionSummary {
  playerId: string
  investigatorId: string | null
  windowKind: WindowKind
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
}

export interface ActionHubViewModel {
  playerId: string
  investigatorId: string | null
  envelope: QuestionEnvelope | null
  windowKind: WindowKind
  focusMode: FocusMode
  /** Single mutually-exclusive central focus modal owner (prevents stacked modals). */
  activeFocusSurface: FocusMode
  promptTitle: string | null
  promptSourceRef: EntityRef | null
  /** All interpreted choices in original backend index order (0..N-1). */
  allChoices: InterpretedChoice[]
  actionDock: ActionDockBuckets
  reactionStack: ReactionStackBuckets
  handChoices: InterpretedChoice[]
  /** Strictly skill-test card commit/uncommit choices (never mixed with Fast plays). */
  skillTestCommitChoices: InterpretedChoice[]
  /** Taking back a card already committed (SkillTestUncommitCard). */
  skillTestUncommitChoices: InterpretedChoice[]
  targetChoices: InterpretedChoice[]
  focusChoices: InterpretedChoice[]
  fallbackChoices: InterpretedChoice[]
  damageAssignment: DamageAssignmentSummary | null
  /** Skill test primary controls (StartSkillTestButton / SkillTestApplyResultsButton). */
  skillTestControls: InterpretedChoice[]
  /** The agenda or act on the spotlight for this seat; set exactly when `activeFocusSurface` is 'agendaAct'. */
  agendaAct: AgendaActSpotlight | null
  /** All seats currently holding a question in game.question (for multi-hand / co-op awareness). */
  seatQuestions: SeatQuestionSummary[]
  /** Enemies attacking right now, the same for every seat: enemyAttackTargets while the attack
   *  resolves, then the attacker of any seat's damage assignment (the backend empties the targets first). */
  attackingEnemyIds: string[]
  /** Guarantees the Choice Conservation Law: every backend index 0..N-1 is accounted for. */
  conservation: ChoiceConservationReport
}
