/* Asks a model for deck-upgrade swaps and keeps only those our own rule code
 * accepts. Rejected swaps go back to the model with the reason, at most
 * `maxCalls` model calls in all; what still fails is dropped. */

import { generateText, Output, type LanguageModel } from 'ai'
import { z } from 'zod'
import { createSession, newErrors, xpSpent, type Session } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import type { DeckValidationError } from '../../frontend/src/arkham/deckUpgrade/deckValidation'
import type { UpgradeCardSource, UpgradeDecklist } from '../../frontend/src/arkham/deckUpgrade/types'

export const PRESETS = ['balanced', 'combat', 'clues', 'survive', 'economy', 'guide'] as const

export type AdviseRequest = {
  gameId: string
  investigatorId: string
  lang: string
  investigator: { code: string; name: string }
  /** The campaign deck as it is now. */
  deck: UpgradeDecklist
  xpAvailable: number
  preset: (typeof PRESETS)[number]
  note?: string
  /** The deck's ArkhamDB / arkham.build description (description_md). */
  guide?: string
  nextScenario?: string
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
const answerSchema = z.object({ swaps: z.array(swapSchema) })

export type AdvisedSwap = z.infer<typeof swapSchema>
export type Dropped = { in: string; out: string; why: string }
export type AdviseResult = { swaps: AdvisedSwap[]; model: string; calls: number; dropped: Dropped[] }

export type AdviseDeps = {
  model: LanguageModel
  modelName: string
  /** Rules data (cards_en.json + taboos). */
  source: UpgradeCardSource
  /** Card names in the user's language. */
  name: (code: string) => string | undefined
  maxCalls?: number
}

const PRESET_TEXT: Record<AdviseRequest['preset'], string> = {
  balanced: 'shore up whatever the deck is weakest at',
  combat: 'defeat enemies faster',
  clues: 'investigate and discover clues',
  survive: 'survive: soak damage and horror, avoid attacks',
  economy: 'more resources and card draw',
  guide: 'follow the upgrade plan in the deck guide',
}

const LANGUAGE: Record<string, string> = { ko: 'Korean', en: 'English', fr: 'French', es: 'Spanish', de: 'German', it: 'Italian', zh: 'Chinese', 'zh-cn': 'Simplified Chinese', ja: 'Japanese', pl: 'Polish', ru: 'Russian', uk: 'Ukrainian', vi: 'Vietnamese' }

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

function cardLine(deps: AdviseDeps, code: string, extra = ''): string {
  const c = deps.source.card(code)
  if (!c) return code
  const text = (c.real_text ?? '').replace(/\s+/g, ' ').slice(0, 220)
  return `${code} | ${deps.name(code) ?? c.real_name} (${c.real_name}) | level ${c.xp ?? '-'} | ${c.faction_code ?? ''} ${c.type_code ?? ''} | ${c.real_traits ?? ''}${extra} | ${text}`
}

function systemPrompt(lang: string): string {
  return [
    'You recommend deck upgrades in Arkham Horror: The Card Game for beginners after a scenario.',
    'An upgrade is a list of one-for-one swaps: remove one card from the deck ("out") and add one card ("in").',
    'Use only card codes from the lists you are given. "out" must come from DECK; "in" must come from CANDIDATES.',
    'Each swap must be affordable on its own with the available XP. Prefer swaps that clearly help the stated direction.',
    `Write "reason", "how" and alternative notes in ${LANGUAGE[lang] ?? lang}, plainly, for someone new to the game.`,
    '"reason" is ONE paragraph that says both why the removed card is the one to give up and why the added card is better there.',
    '"how" says in one or two sentences how to play the added card.',
    '"alternatives": up to two other DECK cards that could be removed for the same added card, each with a short note on when to prefer it and its own reason paragraph.',
    'group "core" = swaps for the chosen direction; group "scenario" = swaps that prepare for the next scenario (only when one is named).',
  ].join('\n')
}

function firstPrompt(req: AdviseRequest, session: Session, deps: AdviseDeps): string {
  const deck = Object.entries(session.prev.slots).map(([code, n]) => cardLine(deps, code, ` | x${n}`))
  const outCards = new Set(Object.keys(session.prev.slots).map((c) => deps.source.card(c)?.real_name))
  const candidates = session.pool.filter((code) => {
    const c = deps.source.card(code)
    // Higher levels of the deck's own cards are shown to the player separately.
    return c && !outCards.has(c.real_name) && (c.xp ?? 0) <= session.xp
  })
  return [
    `INVESTIGATOR: ${req.investigator.name} (${req.investigator.code})`,
    `XP AVAILABLE: ${session.xp}`,
    `DIRECTION: ${PRESET_TEXT[req.preset]}`,
    req.nextScenario ? `NEXT SCENARIO: ${req.nextScenario}` : 'NEXT SCENARIO: unknown (suggest core swaps only)',
    req.note ? `PLAYER'S REQUEST: ${req.note}` : '',
    req.guide ? `DECK GUIDE (from the deck's author):\n${req.guide.slice(0, 4000)}` : '',
    'DECK (code | name | level | class type | traits | copies | text):',
    ...deck,
    'CANDIDATES (code | name | level | class type | traits | text):',
    ...candidates.map((code) => cardLine(deps, code)),
    'Suggest 3 to 5 swaps.',
  ].filter(Boolean).join('\n')
}

function retryPrompt(rejected: Dropped[], accepted: AdvisedSwap[]): string {
  return [
    'Some swaps were rejected by the rules check:',
    ...rejected.map((r) => `- out ${r.out} -> in ${r.in}: ${r.why}`),
    `Already accepted (do not repeat): ${accepted.map((a) => `${a.out}->${a.in}`).join(', ') || 'none'}.`,
    `Suggest ${rejected.length} replacement swap(s) only, following the same rules.`,
  ].join('\n')
}

export async function advise(req: AdviseRequest, deps: AdviseDeps): Promise<AdviseResult> {
  const session = createSession(req.deck, req.xpAvailable, deps.source, req.candidates)
  const maxCalls = deps.maxCalls ?? 3
  const accepted: AdvisedSwap[] = []
  let rejected: Dropped[] = []
  let calls = 0
  const messages: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: firstPrompt(req, session, deps) }]

  while (calls < maxCalls) {
    calls += 1
    let answer: z.infer<typeof answerSchema>
    try {
      const result = await generateText({ model: deps.model, system: systemPrompt(req.lang), messages, output: Output.object({ schema: answerSchema }) })
      answer = result.output
    } catch (e) {
      // A malformed answer costs one call; the next call repeats the same ask.
      if (calls >= maxCalls) throw e
      continue
    }
    messages.push({ role: 'assistant', content: JSON.stringify(answer) })

    rejected = []
    for (const s of answer.swaps) {
      const why = rejectReason(session, accepted, s)
      if (why) {
        rejected.push({ in: s.in, out: s.out, why })
        continue
      }
      const alternatives = s.alternatives.filter((a) => a.out !== s.out && !rejectReason(session, [...accepted, s], { in: s.in, out: a.out }))
      accepted.push({ ...s, alternatives })
    }
    if (rejected.length === 0) break
    messages.push({ role: 'user', content: retryPrompt(rejected, accepted) })
  }

  return { swaps: accepted, model: deps.modelName, calls, dropped: rejected }
}
