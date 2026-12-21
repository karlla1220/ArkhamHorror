import { parseInput } from '@/arkham/i18n'
import { asCardCode, toCardContents } from '@/arkham/types/Card'
import { chaosTokenImageName, tokenOrder } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import type { Target } from '@/arkham/types/Target'
import type { InterpretedChoice } from './types'

/* ST.7, a skill test's results resolving in an order the investigator picks (Game/Runner.hs
 * `SkillTestResultOptions`): a plain ChooseOne whose every choice ends in
 * `SkillTestResultOptions [the results left after it]` (`uiAnd`), so the next one is asked
 * after it. That tail names the question; its length says how many results are left,
 * the one picked now included. How many there were at first is not in state, so it is not said. */
type Msg = { tag?: string; contents?: unknown; messages?: unknown[]; label?: string }
const messagesOf = (choice: InterpretedChoice) => ((choice.message as Msg).messages ?? []) as Msg[]
function restOf(choice: InterpretedChoice): unknown[] | null {
  for (const m of messagesOf(choice)) {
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

/* Who committed the card a result comes from. Its messages name the card, or the skill it became
 * (a skill's effect has `SkillSource <skill id>`, and `game.skills` gives that skill's card); two
 * copies of one card are told apart only that way. Without such a name, a lone committed copy of the code is it. */
function committerOf(game: Game, choice: InterpretedChoice, code: string): string | null {
  const by = game.skillTest?.committedBy ?? {}
  let found: string | null = null
  const walk = (node: unknown, depth: number) => {
    if (found || depth > 8 || node === null || typeof node !== 'object') return
    for (const v of Object.values(node)) {
      const card = typeof v === 'string' ? (by[v] ? v : game.skills?.[v]?.cardId) : undefined
      if (card && by[card]) { found = by[card]; return }
      walk(v, depth + 1)
    }
  }
  walk(messagesOf(choice), 0)
  if (found) return found
  const copies = (game.skillTest?.committedCards ?? []).filter((c) => asCardCode(c).replace(/^c/, '') === code)
  return copies.length === 1 ? by[toCardContents(copies[0]).id] ?? null : null
}

/** Where one result comes from, as its choice says it:
 * - a card its label names (`skillTestCardOption`: `__name=s:"01090"`), and who committed it if they did;
 * - a chaos token (`tokenSkillTestOption`: the label is the face's `{skull}`);
 * - the test's own result (the original option), whose `Successful` message names the
 *   location investigated or the enemy fought / evaded. */
export type ResultSource =
  | { kind: 'card'; code: string; committedBy: string | null }
  | { kind: 'token'; face: string }
  | { kind: 'target'; target: Target }

export function resultSource(game: Game, choice: InterpretedChoice): ResultSource | null {
  const label = (choice.message as Msg).label ?? ''
  if (label.startsWith('$')) {
    const code = parseInput(label).params.__name
    if (typeof code === 'string' && code) {
      return { kind: 'card', code, committedBy: committerOf(game, choice, code) }
    }
  }
  const tag = label.match(/^\{(\w+)\}$/)?.[1]?.toLowerCase()
  const face = tag && tokenOrder.find((f) => chaosTokenImageName(f) === tag)
  if (face) return { kind: 'token', face }
  // On the wire `Successful` is the SkillTestMessage `Successful_` (older fixtures: bare).
  const done = messagesOf(choice)
    .map((m) => (m?.tag === 'SkillTestMessage' ? (m.contents as Msg) : m))
    .find((m) => m?.tag === 'Successful_' || m?.tag === 'Successful')
  const target = Array.isArray(done?.contents) ? (done.contents[0] as unknown[] | undefined)?.[1] : undefined
  if (target && typeof target === 'object') return { kind: 'target', target: target as Target }
  return null
}
