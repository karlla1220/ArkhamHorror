/* Asks a model for deck-upgrade swaps and passes on only those our own rule code
 * accepts, each as soon as it is complete. Rejected swaps go back to the model
 * with the reason, at most `maxCalls` model calls in all; what still fails is
 * reported as dropped. */

import { Output, streamText, type LanguageModel, type ModelMessage } from 'ai'
import { z } from 'zod'
import { createSession, newErrors, xpSpent, type Session } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import type { DeckValidationError } from '../../frontend/src/arkham/deckUpgrade/deckValidation'
import type { UpgradeCardSource, UpgradeDecklist } from '../../frontend/src/arkham/deckUpgrade/types'
import { requestPrompt, stablePrompt, systemPrompt, type PromptCards, type PromptContext } from './prompt'

export const PRESETS = ['balanced', 'combat', 'clues', 'survive', 'economy', 'guide'] as const

export type AdviseRequest = PromptContext & {
  gameId: string
  investigatorId: string
  preset: (typeof PRESETS)[number]
  /** The campaign deck as it is now. */
  deck: UpgradeDecklist
  xpAvailable: number
  /** In-card codes the browser offers (implemented cards). */
  candidates: string[]
}

const altSchema = z.object({ out: z.string(), note: z.string(), reason: z.string() })
const swapSchema = z.object({
  group: z.enum(['core', 'scenario']),
  in: z.string(),
  out: z.string(),
  reason: z.string(),
  how: z.string(),
  alternatives: z.array(altSchema),
})

export type AdvisedSwap = z.infer<typeof swapSchema>
export type Dropped = { in: string; out: string; why: string }
export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type AdviseEvent =
  | { type: 'swap'; swap: AdvisedSwap }
  | { type: 'retry'; n: number }
  | ({ type: 'dropped' } & Dropped)
  | { type: 'done'; model: string; calls: number; usage: Usage; cached?: boolean }

export type AdviseDeps = {
  model: LanguageModel
  modelName: string
  /** Rules data (cards_en.json + taboos). */
  source: UpgradeCardSource
  /** Card facts for the prompt: English data and names in the player's language. */
  cards: PromptCards
  maxCalls?: number
  /** Receives the exact system prompt and messages of every model call (ADVISOR_DUMP_PROMPT). */
  dump?: (prompt: { system: string; messages: ModelMessage[] }) => void
}

function describeError(e: DeckValidationError): string {
  switch (e.type) {
    case 'INVALID_INVESTIGATOR': return 'the investigator is invalid'
    case 'TOO_MANY_CARDS': case 'TOO_FEW_CARDS': return `deck size would be ${e.details.count}, must be ${e.details.countRequired}`
    case 'INVALID_DECK_OPTION': return `breaks the investigator's deckbuilding limit "${e.details.error}" (${e.details.count})`
    case 'INVALID_CARD_COUNT': return e.details.map((d) => `${d.quantity} copies of ${d.code}, limit ${d.limit}`).join('; ')
    case 'DECK_REQUIREMENTS_NOT_MET': return e.details.map((d) => `required card ${d.code} missing`).join('; ')
    case 'FORBIDDEN': return e.details.map((d) => `${d.real_name} is forbidden by the taboo list`).join('; ')
  }
}

/* Why a swap cannot be offered, or null when it can. `accepted` are the swaps
 * already kept: together they must not take out more copies than the deck has. */
export function rejectReason(session: Session, accepted: { in: string; out: string }[], s: { in: string; out: string }): string | null {
  const have = session.prev.slots[s.out] ?? 0
  if (have <= 0) return `${s.out} is not in the deck`
  const out = session.source.card(s.out)
  if (!out || out.xp == null || out.subtype_code) return `${s.out} is a signature, weakness or story card and cannot be removed`
  if (accepted.filter((a) => a.out === s.out).length + 1 > have) return `the deck has only ${have} copies of ${s.out}, already removed by other swaps`
  if (!session.pool.includes(s.in)) return `${s.in} is not in the list of cards this investigator may add`
  const inn = session.source.card(s.in)
  if (inn && inn.real_name === out.real_name && (inn.xp ?? 0) > (out.xp ?? 0)) return `${s.in} is a higher level of ${s.out}; those upgrades are listed separately`
  if (accepted.some((a) => a.in === s.in && a.out === s.out)) return 'this exact swap was already suggested'
  const cost = xpSpent(session, [s])
  if (cost > session.xp) return `costs ${cost} XP but only ${session.xp} XP is available`
  const errors = newErrors(session, [s])
  if (errors.length > 0) return `breaks a deck rule: ${errors.map(describeError).join('; ')}`
  return null
}

function retryPrompt(rejected: Dropped[], accepted: AdvisedSwap[]): string {
  return [
    'Some swaps were rejected by the rules check:',
    ...rejected.map((r) => `- out ${r.out} -> in ${r.in}: ${r.why}`),
    `Already accepted (do not repeat): ${accepted.map((a) => `${a.out}->${a.in}`).join(', ') || 'none'}.`,
    `Suggest ${rejected.length} replacement swap(s) only, following the same rules.`,
  ].join('\n')
}

export async function* adviseStream(req: AdviseRequest, deps: AdviseDeps): AsyncGenerator<AdviseEvent> {
  const session = createSession(req.deck, req.xpAvailable, deps.source, req.candidates)
  const maxCalls = deps.maxCalls ?? 3
  const system = systemPrompt(req.lang)
  // The stable part ends in a cache breakpoint (Anthropic); other providers ignore it and cache a repeated prefix themselves.
  const messages: ModelMessage[] = [{
    role: 'user',
    content: [
      { type: 'text', text: stablePrompt(req, session, deps.cards), providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } } },
      { type: 'text', text: requestPrompt(req, session) },
    ],
  }]
  const accepted: AdvisedSwap[] = []
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  let rejected: Dropped[] = []
  let calls = 0

  while (calls < maxCalls) {
    calls += 1
    deps.dump?.({ system, messages })
    const answered: AdvisedSwap[] = []
    const fresh: Dropped[] = []
    let failure: unknown
    const result = streamText({ model: deps.model, system, messages, output: Output.array({ element: swapSchema }), onError: ({ error }) => { failure = error } })
    try {
      for await (const s of result.elementStream) {
        answered.push(s)
        const why = rejectReason(session, accepted, s)
        if (why) {
          fresh.push({ in: s.in, out: s.out, why })
          continue
        }
        const alternatives = s.alternatives.filter((a) => a.out !== s.out && !rejectReason(session, [...accepted, s], { in: s.in, out: a.out }))
        const swap = { ...s, alternatives }
        accepted.push(swap)
        yield { type: 'swap', swap }
      }
      const u = await result.usage
      usage.input += u.inputTokens ?? 0
      usage.output += u.outputTokens ?? 0
      usage.cacheRead += u.inputTokenDetails?.cacheReadTokens ?? 0
      usage.cacheWrite += u.inputTokenDetails?.cacheWriteTokens ?? 0
    } catch (e) {
      failure ??= e
    }
    if (failure && answered.length === 0) {
      // A broken answer costs one call; the next call repeats the same ask.
      if (calls >= maxCalls) throw failure
      continue
    }
    rejected = fresh
    if (rejected.length === 0 || calls >= maxCalls) break
    messages.push({ role: 'assistant', content: JSON.stringify({ elements: answered }) })
    messages.push({ role: 'user', content: retryPrompt(rejected, accepted) })
    yield { type: 'retry', n: calls }
  }

  for (const d of rejected) yield { type: 'dropped', ...d }
  yield { type: 'done', model: deps.modelName, calls, usage }
}
