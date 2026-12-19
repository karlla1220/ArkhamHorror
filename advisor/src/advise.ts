/* Asks a model for deck-upgrade swaps (a Permanent comes in with no card out) and
 * passes on only those our own rule code accepts. One call answers in two parts: "picks" ({ out, in }, most important
 * first) and then "details" (the text for each pick, in the same order). Each
 * pick is checked as soon as it is complete and sent as a `pick` event; each
 * detail is translated (translate.ts), given card names (names.ts) and sent as a
 * `detail` event while the model goes on writing. Rejected picks go back to the
 * model with the reason, at most `maxCalls` model calls in all; what still fails
 * is reported as dropped. */

import { Output, streamText, type LanguageModel, type ModelMessage } from 'ai'
import { z } from 'zod'
import { createSession, fitSwap, newErrors, xpSpent, type Session } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import type { DeckValidationError } from '../../frontend/src/arkham/deckUpgrade/deckValidation'
import type { UpgradeCardSource, UpgradeDecklist } from '../../frontend/src/arkham/deckUpgrade/types'
import { placeholders, substituteNames } from './names'
import { requestPrompt, shownCandidates, stablePrompt, systemPrompt, type PromptCards, type PromptContext } from './prompt'
import type { Translator } from './translate'

export const THINKING = ['low', 'medium', 'high'] as const
export type Thinking = (typeof THINKING)[number]

export type AdviseRequest = PromptContext & {
  gameId: string
  investigatorId: string
  /** The campaign deck as it is now. */
  deck: UpgradeDecklist
  xpAvailable: number
  /** In-card codes the browser offers (implemented cards). */
  candidates: string[]
}

const PLAIN = 'Plain English. Refer to every card, investigators included, ONLY as [[code]] with its code from the tables, never by name.'

/* The answer's shape, with this request's codes as enums: "out" only a card the
 * deck may lose, "in" only a candidate the table shows. */
export function answerSchema(removable: string[], candidates: string[]) {
  const out = z.enum(removable as [string, ...string[]]).describe('Code of the DECK card to remove.')
  const inn = z.enum(candidates as [string, ...string[]]).describe('Code of the CANDIDATES card to add.')
  return z.object({
    picks: z.array(z.object({ out: out.nullable().describe('Code of the DECK card to remove; null when "in" is a Permanent.'), in: inn })).min(1).max(10).describe('The swaps, most important first.'),
    details: z.array(z.object({
      reason: z.string().describe(`At most two sentences: why give up [[out]] and why [[in]] does better there (with no out: why this deck wants [[in]]). ${PLAIN}`),
      how: z.string().describe(`One sentence: how to play [[in]]. ${PLAIN}`),
      alternatives: z.array(z.object({
        out,
        note: z.string().describe(`At most 12 words: when to remove this card instead. ${PLAIN}`),
      })).max(2).describe('Other DECK cards that could be removed for the same [[in]]; none for a Permanent.'),
    })).describe('One entry per pick, in the same order as picks.'),
  })
}

type Answer = z.infer<ReturnType<typeof answerSchema>>
type Pick = { out: string | null; in: string }
type Detail = Answer['details'][number]
const pickShape = z.object({ out: z.string().nullable(), in: z.string() })
const detailShape = z.object({ reason: z.string(), how: z.string(), alternatives: z.array(z.object({ out: z.string(), note: z.string() })) })

export type Dropped = Pick & { why: string }
export type Usage = { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number }
export type DetailText = { reason: string; how: string; alternatives: { out: string; note: string }[] }

export type AdviseEvent =
  /** No `out` for a Permanent: it takes no other card's place. */
  | { type: 'pick'; id: number; out: string | null; in: string }
  /** Final text in the player's language with card names; `raw` is the model's English with [[code]], for debugging. */
  | ({ type: 'detail'; id: number; raw: DetailText } & DetailText)
  | { type: 'retry'; n: number }
  /** `id` when a pick already sent is taken back (its text broke a rule). */
  | ({ type: 'dropped'; id?: number } & Dropped)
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
  /** ADVISOR_THINKING, for the advice call only; unset = the provider's default. */
  thinking?: Thinking
  maxCalls?: number
  /** Receives the exact system prompt and messages of every model call (ADVISOR_DUMP_PROMPT). */
  dump?: (prompt: { system: string; messages: ModelMessage[] }) => void
}

/* ADVISOR_THINKING as each provider spells it. */
export function thinkingOptions(level: Thinking | undefined) {
  if (!level) return undefined
  return { google: { thinkingConfig: { thinkingLevel: level } }, anthropic: { effort: level } }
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
export function rejectReason(session: Session, accepted: Pick[], s: Pick): string | null {
  const inn = session.source.card(s.in)
  if (s.out === null) {
    if (!inn?.permanent) return `${s.in} is not a Permanent, so a card must go out for it`
  } else {
    const have = session.prev.slots[s.out] ?? 0
    if (have <= 0) return `${s.out} is not in the deck`
    const out = session.source.card(s.out)
    if (!out || out.xp == null || out.subtype_code) return `${s.out} is a signature, weakness or story card and cannot be removed`
    if (accepted.filter((a) => a.out === s.out).length + 1 > have) return `the deck has only ${have} copies of ${s.out}, already removed by other swaps`
    if (inn && inn.real_name === out.real_name) return `${s.in} and ${s.out} are the same card at different levels; those upgrades are listed separately`
  }
  if (!session.pool.includes(s.in)) return `${s.in} is not in the list of cards this investigator may add`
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
function unknownMention(d: Detail, allowed: Set<string>, names: [string, string][]): string | null {
  const texts = [d.reason, d.how, ...d.alternatives.map((a) => a.note)]
  const unknown = [...new Set(texts.flatMap(placeholders))].filter((code) => !allowed.has(code))
  if (unknown.length) return `the text names [[${unknown.join(']], [[')}]], which are not in the DECK or CANDIDATES tables`
  const plain = texts.join('\n').replace(/\[\[[^\]]*\]\]/g, ' ')
  const byName = names.filter(([, name]) => new RegExp(`(^|[^A-Za-z])${escapeRegExp(name)}(?![A-Za-z])`).test(plain))
  return byName.length
    ? `the text writes ${byName.map(([code, name]) => `"${name}" instead of [[${code}]]`).join(', ')}; write every card as its placeholder`
    : null
}

/* Final text for one detail: translated (if not English), then real names. */
async function finishDetail(d: DetailText, req: AdviseRequest, deps: AdviseDeps): Promise<DetailText> {
  let texts = [{ id: 'reason', text: d.reason }, { id: 'how', text: d.how }, ...d.alternatives.map((a, i) => ({ id: `alt${i}`, text: a.note }))]
  if (deps.translator && req.lang !== 'en') texts = await deps.translator.translate(texts)
  const name = (code: string) => deps.cards.name(code) ?? deps.cards.card(code)?.name
  const text = (id: string) => substituteNames(texts.find((t) => t.id === id)?.text ?? '', name, req.lang)
  return { reason: text('reason'), how: text('how'), alternatives: d.alternatives.map((a, i) => ({ out: a.out, note: text(`alt${i}`) })) }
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

function retryPrompt(rejected: Dropped[], accepted: Pick[]): string {
  return [
    'Some picks were rejected by the rules check:',
    ...rejected.map((r) => `- out ${r.out ?? 'null'} -> in ${r.in}: ${r.why}`),
    `Already accepted (do not repeat): ${accepted.map((a) => `${a.out ?? 'null'}->${a.in}`).join(', ') || 'none'}.`,
    `Give ${rejected.length} replacement pick(s) only, then their details in the same order, following the same rules.`,
  ].join('\n')
}

const addUsage = (sum: Usage, u: { inputTokens?: number; outputTokens?: number; outputTokenDetails?: { reasoningTokens?: number }; inputTokenDetails?: { cacheReadTokens?: number; cacheWriteTokens?: number } }) => {
  sum.input += u.inputTokens ?? 0
  sum.output += u.outputTokens ?? 0
  sum.reasoning += u.outputTokenDetails?.reasoningTokens ?? 0
  sum.cacheRead += u.inputTokenDetails?.cacheReadTokens ?? 0
  sum.cacheWrite += u.inputTokenDetails?.cacheWriteTokens ?? 0
}

export async function* adviseStream(req: AdviseRequest, deps: AdviseDeps): AsyncGenerator<AdviseEvent> {
  const out = channel<AdviseEvent>()
  void produce(req, deps, out).then(() => out.end(), (e) => out.fail(e))
  yield* out
}

async function produce(req: AdviseRequest, deps: AdviseDeps, out: ReturnType<typeof channel<AdviseEvent>>): Promise<void> {
  const session = createSession(req.deck, req.xpAvailable, deps.source, req.candidates)
  const maxCalls = deps.maxCalls ?? 3
  const usage: Usage = { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }
  const translateUsage = (): Usage => ({ ...(deps.translator?.usage ?? { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }) })
  const shown = shownCandidates(session)
  const removable = Object.keys(session.prev.slots).filter((code) => {
    const c = session.source.card(code)
    return c && c.xp != null && !c.subtype_code
  })
  if (removable.length === 0 || shown.codes.length === 0) {
    // Nothing to remove or nothing affordable to add: no question to ask.
    console.warn(`advice skipped, no question to ask: investigator ${req.investigator.code}, deck investigator ${req.deck.investigator_code}, removable ${removable.length}, candidates ${req.candidates.length} sent / ${session.pool.length} deck may take / ${shown.codes.length} shown, xp ${req.xpAvailable}`)
    out.push({ type: 'done', model: deps.modelName, calls: 0, usage: { advise: usage, translate: translateUsage() } })
    return
  }
  const schema = answerSchema(removable, shown.codes)
  const system = systemPrompt()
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
  const accepted: (Pick & { id: number })[] = []
  const finishing: Promise<void>[] = []
  let nextId = 0
  let rejected: (Dropped & { id?: number })[] = []
  let calls = 0

  while (calls < maxCalls) {
    calls += 1
    deps.dump?.({ system, messages })
    const fresh: (Dropped & { id?: number })[] = []
    // This call's pick index -> the id sent, or null when the pick was rejected.
    const local: (number | null)[] = []
    let picksSeen = 0
    let detailsSeen = 0
    let failure: unknown
    let last: Partial<Answer> = {}

    const takePick = (raw: unknown, i: number) => {
      const p = pickShape.safeParse(raw)
      if (!p.success) {
        local[i] = null
        return
      }
      // A card named to go out for a Permanent stays in the deck.
      const pick: Pick = { in: p.data.in, out: fitSwap(session, p.data).out }
      const why = rejectReason(session, accepted, pick)
      if (why) {
        local[i] = null
        fresh.push({ ...pick, why })
        return
      }
      const id = nextId++
      local[i] = id
      accepted.push({ ...pick, id })
      out.push({ type: 'pick', id, out: pick.out, in: pick.in })
    }
    const takeDetail = (raw: unknown, i: number) => {
      const id = local[i]
      if (id == null) return
      const pick = accepted.find((a) => a.id === id)
      const d = detailShape.safeParse(raw)
      if (!pick || !d.success) return
      const why = unknownMention(d.data, allowed, names)
      if (why) {
        // The pick was already sent: take it back and ask for another.
        accepted.splice(accepted.indexOf(pick), 1)
        fresh.push({ in: pick.in, out: pick.out, why, id })
        out.push({ type: 'dropped', id, in: pick.in, out: pick.out, why })
        return
      }
      const others = accepted.filter((a) => a !== pick)
      const alternatives = d.data.alternatives.filter((a) => pick.out !== null && a.out !== pick.out && !rejectReason(session, [...others, pick], { in: pick.in, out: a.out }))
      const raw2 = { ...d.data, alternatives }
      finishing.push(finishDetail(raw2, req, deps).then((final) => out.push({ type: 'detail', id, ...final, raw: raw2 })))
    }

    const result = streamText({
      model: deps.model, instructions: system, messages,
      output: Output.object({ schema }),
      providerOptions: thinkingOptions(deps.thinking),
      // A stalled call would hold every joined ask; high thinking took under 60 s when measured.
      abortSignal: AbortSignal.timeout(120_000),
      onError: ({ error }) => { failure = error },
    })
    try {
      for await (const partial of result.partialOutputStream) {
        last = partial as Partial<Answer>
        const picks = (last.picks ?? []) as unknown[]
        // An element is complete once the next one has started (or the picks have ended).
        const picksDone = last.details !== undefined ? picks.length : picks.length - 1
        while (picksSeen < picksDone) takePick(picks[picksSeen], picksSeen++)
        const details = (last.details ?? []) as unknown[]
        while (detailsSeen < details.length - 1) takeDetail(details[detailsSeen], detailsSeen++)
      }
      const final = await result.output
      last = final
      while (picksSeen < final.picks.length) takePick(final.picks[picksSeen], picksSeen++)
      while (detailsSeen < final.details.length) takeDetail(final.details[detailsSeen], detailsSeen++)
    } catch (e) {
      failure ??= e
      // A cut-off or off-schema answer: keep what was complete, the last detail included if it parses.
      const details = (last.details ?? []) as unknown[]
      while (detailsSeen < details.length) takeDetail(details[detailsSeen], detailsSeen++)
    }
    try {
      addUsage(usage, await result.usage)
    } catch {
      // No usage for a failed call.
    }
    if (failure && picksSeen === 0) {
      // A broken answer costs one call; the next call repeats the same ask.
      if (calls >= maxCalls) {
        await Promise.all(finishing)
        throw failure
      }
      continue
    }
    rejected = fresh
    if (rejected.length === 0 || calls >= maxCalls) break
    messages.push({ role: 'assistant', content: JSON.stringify(last) })
    messages.push({ role: 'user', content: retryPrompt(rejected, accepted) })
    out.push({ type: 'retry', n: calls })
  }

  await Promise.all(finishing)
  // Picks taken back were reported when it happened.
  for (const d of rejected) if (d.id === undefined) out.push({ type: 'dropped', in: d.in, out: d.out, why: d.why })
  out.push({ type: 'done', model: deps.modelName, calls, usage: { advise: usage, translate: translateUsage() } })
}
