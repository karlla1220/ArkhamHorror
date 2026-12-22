import type { RevealStrategy } from '@/arkham/types/SkillTest'
import type { ChaosBagStep, ChaosBagStepState } from '@/arkham/types/ChaosBag'
import type { ChaosToken } from '@/arkham/types/ChaosToken'

/* Which of a skill test's tokens came out of the bag together.
 *
 * The test's own reveal (ST.3) is one request for `revealStrategy`: those tokens are
 * revealed at once. Every token after them came from a later "reveal another"
 * (a Cultist on Hard, a bless/curse, "reveal another token" on a symbol), which the
 * engine draws one at a time, each after the token before it has resolved
 * (DrawAnotherChaosToken is always Reveal 1). The tokens arrive in draw order
 * (`skillTestChaosTokens` is the set-aside list), so position decides.
 *
 * The log cannot tell these apart: a MultiReveal (Glimpse the Void, Cats of Ulthar)
 * is two requests and two `log.drawsChaosTokens` rows, the same rows a sequential
 * draw leaves. `revealStrategy` is recomputed from the modifiers as they stand, so a
 * modifier that leaves after the reveal shifts the split; that is the backend's to fix. */
export function revealedTogether(strategy: RevealStrategy | undefined): number {
  if (!strategy) return 1
  switch (strategy.tag) {
    case 'Reveal':
      return strategy.contents
    // The bag keeps only the chosen ones: the test gets `m`, the rest go back.
    case 'RevealAndChoose':
      return strategy.contents[1]
    case 'MultiReveal':
      return revealedTogether(strategy.contents[0]) + revealedTogether(strategy.contents[1])
    default: {
      const never: never = strategy
      return never
    }
  }
}

/** The reveal each token at `position` (draw order) belongs to: 0 is the test's own,
 * 1, 2, ... each later "reveal another". */
export function revealBatch(position: number, together: number): number {
  return position < together ? 0 : position - together + 1
}

/** The faces face up in the bag's open draw (`chaosBag.choice`): what a "reveal N, choose M" has
 * drawn so far, before the choice. The log names only the ones kept, and only after it. */
export function openDrawTokens(state: ChaosBagStepState | ChaosBagStep | null | undefined): ChaosToken[] {
  if (!state) return []
  switch (state.tag) {
    case 'Resolved':
      return state.tokens
    case 'Decided':
    case 'Undecided':
    case 'Deciding':
      return openDrawTokens(state.step)
    case 'Choose':
    case 'ChooseMatch':
    case 'ChooseMatchChoice':
      return [...state.steps.flatMap(openDrawTokens), ...state.tokenGroups.flat()]
    case 'Draw':
    case 'DrawUntil':
      return []
    default: {
      const never: never = state
      return never
    }
  }
}
