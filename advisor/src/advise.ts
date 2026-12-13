/* Asks a model for deck-upgrade swaps and passes on only those our own rule code
 * accepts. The model writes English and names cards as [[code]]; each accepted
 * swap is translated (translate.ts) and given real card names (names.ts) while
 * the model goes on writing the next, and is sent when ready. Rejected swaps go
 * back to the model with the reason, at most `maxCalls` model calls in all; what
 * still fails is reported as dropped. */

import { Output, streamText, type LanguageModel, type ModelMessage } from 'ai'
import { z } from 'zod'
import { createSession, newErrors, xpSpent, type Session } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import type { DeckValidationError } from '../../frontend/src/arkham/deckUpgrade/deckValidation'
import type { UpgradeCardSource, UpgradeDecklist } from '../../frontend/src/arkham/deckUpgrade/types'
import { placeholders, substituteNames } from './names'
import { requestPrompt, shownCandidates, stablePrompt, systemPrompt, type PromptCards, type PromptContext } from './prompt'
import type { Translator } from './translate'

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

const PLAIN = 'Plain English. Refer to every card, investigators included, ONLY as [[code]] with its code from the tables, never by name.'
const altSchema = z.object({
  out: z.string().describe('Code of another DECK card that could be removed instead.'),
  note: z.string().describe(`When to prefer this one. ${PLAIN}`),
  reason: z.string().describe(`One paragraph: why remove this card for the added one. ${PLAIN}`),
})
const swapSchema = z.object({
  group: z.enum(['core', 'scenario']),
  in: z.string().describe('Code of the CANDIDATES card to add.'),
  out: z.string().describe('Code of the DECK card to remove.'),
  reason: z.string().describe(`One paragraph: why remove "out" and why "in" does better. ${PLAIN}`),
  how: z.string().describe(`One or two sentences on how to play "in". ${PLAIN}`),
  alternatives: z.array(altSchema),
})

type ModelSwap = z.infer<typeof swapSchema>
/* What the browser gets: final text in its language with card names, and the
 * model's English with [[code]] placeholders as `raw`, for debugging. */
export type AdvisedSwap = ModelSwap & { raw: { reason: string; how: string; alternatives: { out: string; note: string; reason: string }[] } }
export type Dropped = { in: string; out: string; why: string }
export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type AdviseEvent =
  | { type: 'swap'; swap: AdvisedSwap }
  | { type: 'retry'; n: number }
  | ({ type: 'dropped' } & Dropped)
  | { type: 'done'; model: string; calls: number; usage: { advise: Usage; translate: Usage }; cached?: boolean }

export type AdviseDeps = {
  model: LanguageModel
  modelName: string
  /** Rules data (cards_en.json + taboos). */
  source: UpgradeCardSource
  /** Card facts for the prompt: English data and names in the player's language. */
  cards: PromptCards
  /** Puts the English advice into the player's language; none for English. */
  translator?: Translator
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

const escapeRegExp = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/* Every [[code]] the advice names must be a card from the tables (or an investigator),
 * and a card from the tables must not appear by its English name: plain text is
 * translated as a word, so the official localized name would be lost. */
function unknownMention(s: ModelSwap, allowed: Set<string>, names: [string, string][]): string | null {
  const texts = [s.reason, s.how, ...s.alternatives.flatMap((a) => [a.note, a.reason])]
  const unknown = [...new Set(texts.flatMap(placeholders))].filter((code) => !allowed.has(code))
  if (unknown.length) return `the text names [[${unknown.join(']], [[')}]], which are not in the DECK or CANDIDATES tables`
  const plain = texts.join('\n').replace(/\[\[[^\]]*\]\]/g, ' ')
  const byName = names.filter(([, name]) => new RegExp(`(^|[^A-Za-z])${escapeRegExp(name)}(?![A-Za-z])`).test(plain))
  return byName.length
    ? `the text writes ${byName.map(([code, name]) => `"${name}" instead of [[${code}]]`).join(', ')}; write every card as its placeholder`
    : null
}

/* Final text for one accepted swap: translated (if not English), then real names. */
async function finish(s: ModelSwap, req: AdviseRequest, deps: AdviseDeps): Promise<AdvisedSwap> {
  const raw = { reason: s.reason, how: s.how, alternatives: s.alternatives.map((a) => ({ ...a })) }
  let texts = [{ id: 'reason', text: s.reason }, { id: 'how', text: s.how }, ...s.alternatives.flatMap((a, i) => [{ id: `alt${i}.note`, text: a.note }, { id: `alt${i}.reason`, text: a.reason }])]
  if (deps.translator && req.lang !== 'en') texts = await deps.translator.translate(texts)
  const name = (code: string) => deps.cards.name(code) ?? deps.cards.card(code)?.name
  const text = (id: string) => substituteNames(texts.find((t) => t.id === id)?.text ?? '', name, req.lang)
  return {
    ...s,
    reason: text('reason'),
    how: text('how'),
    alternatives: s.alternatives.map((a, i) => ({ ...a, note: text(`alt${i}.note`), reason: text(`alt${i}.reason`) })),
    raw,
  }
}

/* Events pushed from several places (the model stream, translations finishing), read in order. */
function channel<T>() {
  const items: T[] = []
  let wake: (() => void) | null = null
  let ended = false
  let failure: unknown = null
  const poke = () => { wake?.(); wake = null }
  return {
    push(item: T) { items.push(item); poke() },
    end() { ended = true; poke() },
    fail(e: unknown) { failure = e; ended = true; poke() },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (items.length) yield items.shift() as T
        if (failure) throw failure
        if (ended) return
        await new Promise<void>((r) => { wake = r })
      }
    },
  }
}

function retryPrompt(rejected: Dropped[], accepted: ModelSwap[]): string {
  return [
    'Some swaps were rejected by the rules check:',
    ...rejected.map((r) => `- out ${r.out} -> in ${r.in}: ${r.why}`),
    `Already accepted (do not repeat): ${accepted.map((a) => `${a.out}->${a.in}`).join(', ') || 'none'}.`,
    `Suggest ${rejected.length} replacement swap(s) only, following the same rules.`,
  ].join('\n')
}

export async function* adviseStream(req: AdviseRequest, deps: AdviseDeps): AsyncGenerator<AdviseEvent> {
  const out = channel<AdviseEvent>()
  void produce(req, deps, out).then(() => out.end(), (e) => out.fail(e))
  yield* out
}

async function produce(req: AdviseRequest, deps: AdviseDeps, out: ReturnType<typeof channel<AdviseEvent>>): Promise<void> {
  const session = createSession(req.deck, req.xpAvailable, deps.source, req.candidates)
  const maxCalls = deps.maxCalls ?? 3
  const system = systemPrompt()
  const shown = shownCandidates(session)
  const allowed = new Set([...Object.keys(session.prev.slots), ...shown.codes, req.investigator.code, ...(req.team ?? []).map((m) => m.code)])
  // Case-sensitive English names, long enough not to be an ordinary word; first names stand for investigators.
  const names: [string, string][] = [...allowed].flatMap((code) => {
    const n = deps.source.card(code)?.real_name
    if (!n || n.length < 4) return []
    const first = n.split(' ')[0]
    return code === req.investigator.code || (req.team ?? []).some((m) => m.code === code) ? [[code, n], [code, first]] : [[code, n]]
  })
  // The stable part ends in a cache breakpoint (Anthropic); other providers ignore it and cache a repeated prefix themselves.
  const messages: ModelMessage[] = [{
    role: 'user',
    content: [
      { type: 'text', text: stablePrompt(req, session, deps.cards, shown), providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } } },
      { type: 'text', text: requestPrompt(req, session) },
    ],
  }]
  const accepted: ModelSwap[] = []
  const finishing: Promise<void>[] = []
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  let rejected: Dropped[] = []
  let calls = 0

  while (calls < maxCalls) {
    calls += 1
    deps.dump?.({ system, messages })
    const answered: ModelSwap[] = []
    const fresh: Dropped[] = []
    let failure: unknown
    const result = streamText({ model: deps.model, instructions: system, messages, output: Output.array({ element: swapSchema }), onError: ({ error }) => { failure = error } })
    try {
      for await (const s of result.elementStream) {
        answered.push(s)
        const why = rejectReason(session, accepted, s) ?? unknownMention(s, allowed, names)
        if (why) {
          fresh.push({ in: s.in, out: s.out, why })
          continue
        }
        const alternatives = s.alternatives.filter((a) => a.out !== s.out && !rejectReason(session, [...accepted, s], { in: s.in, out: a.out }))
        const swap = { ...s, alternatives }
        accepted.push(swap)
        // Translated while the model writes the next one; sent when ready.
        finishing.push(finish(swap, req, deps).then((final) => out.push({ type: 'swap', swap: final })))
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
      if (calls >= maxCalls) {
        await Promise.all(finishing)
        throw failure
      }
      continue
    }
    rejected = fresh
    if (rejected.length === 0 || calls >= maxCalls) break
    messages.push({ role: 'assistant', content: JSON.stringify({ elements: answered }) })
    messages.push({ role: 'user', content: retryPrompt(rejected, accepted) })
    out.push({ type: 'retry', n: calls })
  }

  await Promise.all(finishing)
  for (const d of rejected) out.push({ type: 'dropped', ...d })
  const none: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  out.push({ type: 'done', model: deps.modelName, calls, usage: { advise: usage, translate: deps.translator ? { ...deps.translator.usage } : none } })
}
