import { parseInput } from '@/arkham/i18n'
import { asCardCode, toCardContents } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import type { InterpretedChoice } from './types'

/* ST.7, a skill test's results resolving in an order the investigator picks (Game/Runner.hs
 * `SkillTestResultOptions`): a plain ChooseOne whose every choice ends in
 * `SkillTestResultOptions [the results left after it]` (`uiAnd`), so the next one is asked
 * after it. That tail names the question; its length says how many results are left,
 * the one picked now included. How many there were at first is not in state, so it is not said. */
type Msg = { tag?: string; contents?: unknown; messages?: unknown[] }
function restOf(choice: InterpretedChoice): unknown[] | null {
  for (const m of ((choice.message as Msg).messages ?? []) as Msg[]) {
    const inner = m?.tag === 'SkillTestMessage' ? (m.contents as Msg | undefined) : null
    if (inner?.tag === 'SkillTestResultOptions_') return Array.isArray(inner.contents) ? inner.contents : []
  }
  return null
}

/** The results left to resolve, when this question orders a test's results; null otherwise. */
export function resultsLeft(game: Game, choices: InterpretedChoice[]): number | null {
  if (!game.skillTest || choices.length === 0) return null
  const rests = choices.map(restOf)
  if (rests.some((r) => r === null)) return null
  return Math.max(choices.length, ...rests.map((r) => r!.length + 1))
}

/** The card a result's label names (`__name=s:"01090"`), and who committed it to the test, if they did. */
export function resultCard(game: Game, label: string): { code: string; committedBy: string | null } | null {
  if (!label.startsWith('$')) return null // engine text names no card ("Damage Ghoul")
  const code = parseInput(label).params.__name
  if (typeof code !== 'string' || !code) return null
  const card = game.skillTest?.committedCards.find((c) => asCardCode(c).replace(/^c/, '') === code)
  return { code, committedBy: (card && game.skillTest?.committedBy[toCardContents(card).id]) || null }
}
