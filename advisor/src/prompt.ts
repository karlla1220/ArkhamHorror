/* The prompt, built from card data so the model reads facts instead of guessing
 * them. Stable part first (rules, investigator, team, campaign, guide, deck and
 * candidate tables), per-request part last, so a provider can cache the prefix. */

import { xpSpent, type Session } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import type { DeckOption } from '../../frontend/src/arkham/deckUpgrade/types'

/* What the prompt reads from cards_en.json (ArkhamDB's export). */
export type RawCard = {
  code: string
  name: string
  real_name: string
  subname?: string
  xp?: number | null
  cost?: number | null
  faction_code?: string
  faction2_code?: string | null
  faction3_code?: string | null
  type_code?: string
  subtype_code?: string | null
  real_slot?: string | null
  real_traits?: string | null
  real_text?: string | null
  skill_willpower?: number
  skill_intellect?: number
  skill_combat?: number
  skill_agility?: number
  skill_wild?: number
  health?: number | null
  sanity?: number | null
  deck_options?: DeckOption[] | null
  deck_requirements?: { size?: number | null } | null
}

export type PromptCards = {
  /** English card data. */
  card: (code: string) => RawCard | undefined
  /** The name in the player's language: only for putting names into the answer (names.ts). */
  name: (code: string) => string | undefined
}

export type PromptContext = {
  lang: string
  investigator: { code: string; name: string }
  trauma?: { physical?: number; mental?: number }
  team?: { code: string; name?: string }[]
  campaign?: { name?: string; played?: string; next?: string }
  guide?: string
  preset: string
  note?: string
}

export const PRESET_TEXT: Record<string, string> = {
  balanced: 'shore up whatever the deck is weakest at',
  combat: 'defeat enemies faster',
  clues: 'investigate and discover clues',
  survive: 'survive: soak damage and horror, avoid attacks',
  economy: 'more resources and card draw',
  guide: 'follow the upgrade plan in the deck guide',
}

const ICON_WORDS: Record<string, string> = {
  action: 'Action:', free: 'Free:', reaction: 'Reaction:', fast: 'Fast',
  willpower: 'Willpower', intellect: 'Intellect', combat: 'Combat', agility: 'Agility', wild: 'Wild',
  skull: 'Skull', cultist: 'Cultist', tablet: 'Tablet', elder_thing: 'Elder Thing', elder_sign: 'Elder Sign',
  auto_fail: 'Auto-fail', bless: 'Bless', curse: 'Curse', frost: 'Frost', per_investigator: 'per investigator',
}

/* ArkhamDB markup in plain words: [action] -> "Action:", [[Trait]] -> Trait, no HTML. */
export function plainText(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([a-z_]+)\]/g, (_, k: string) => ICON_WORDS[k] ?? k.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '))
    .replace(/<\/?[a-z][^>]*>/gi, '')
    // "[action]: Fight." would read "Action:: Fight."
    .replace(/:\s*:/g, ':')
}

/* One markdown table cell: one line, pipes escaped, "-" when empty. */
export function cell(value: unknown): string {
  const s = String(value ?? '').replace(/\s*\n\s*/g, ' / ').replace(/\|/g, '\\|').trim()
  return s === '' ? '-' : s
}

export function table(header: string[], rows: unknown[][]): string {
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ].join('\n')
}

const classOf = (c: RawCard) => [c.faction_code, c.faction2_code, c.faction3_code].filter(Boolean).join('/')
const icons = (c: RawCard) => [['W', c.skill_willpower], ['I', c.skill_intellect], ['C', c.skill_combat], ['A', c.skill_agility], ['wild', c.skill_wild]]
  .filter(([, n]) => n).map(([k, n]) => `${k}${n}`).join(' ')
const soak = (c: RawCard) => (c.type_code === 'asset' && (c.health != null || c.sanity != null) ? `${c.health ?? 0}/${c.sanity ?? 0}` : '')
const stats = (c: RawCard) => `Willpower ${c.skill_willpower ?? '-'}, Intellect ${c.skill_intellect ?? '-'}, Combat ${c.skill_combat ?? '-'}, Agility ${c.skill_agility ?? '-'}, Health ${c.health ?? '-'}, Sanity ${c.sanity ?? '-'}`

const TAGS: Record<string, string> = { hh: 'heals horror', hd: 'heals damage', se: 'seals tokens', pa: 'parley', fa: 'firearm' }

/* An investigator's deckbuilding option in words. */
export function optionText(o: DeckOption): string {
  const what: string[] = []
  if (o.faction?.length) what.push(`${o.faction.join(' or ')} cards`)
  if (o.faction_select?.length) what.push(`cards of one class chosen from ${o.faction_select.join(', ')}`)
  if (o.option_select?.length) what.push(`one chosen option: ${o.option_select.map((x) => x.name ?? optionText(x)).join('; ')}`)
  if (o.type?.length) what.push(`${o.type.join(' or ')} cards`)
  if (o.trait?.length) what.push(`cards with the trait ${o.trait.join(' or ')}`)
  if (o.uses?.length) what.push(`cards with uses (${o.uses.join(', ')})`)
  if (o.tag?.length) what.push(`cards that ${o.tag.map((t) => TAGS[t] ?? t).join(' or ')}`)
  if (o.slot?.length) what.push(`${o.slot.join(' or ')} slot cards`)
  if (o.text?.length) what.push('cards with a specific text')
  if (o.permanent) what.push('Permanent cards')
  const level = o.level ?? o.base_level
  const parts = [`${o.not ? 'May NOT take' : 'May take'}: ${what.join(', ') || 'cards'}`]
  if (level) parts.push(`level ${level.min}-${level.max}`)
  if (o.limit) parts.push(`at most ${o.limit} such cards in the deck`)
  if (o.atleast) parts.push(`must have at least ${o.atleast.min}`)
  return parts.join(', ')
}

/* XP to take each candidate in place of a level-0 card of the deck, from our
 * own calculator (level min 1, Exceptional x2, taboo, Myriad). */
export function swapInXp(session: Session, codes: string[]): Map<string, number> {
  const level0 = Object.keys(session.prev.slots).filter((code) => {
    const c = session.source.card(code)
    return c && c.xp === 0 && !c.subtype_code
  })
  const out = new Map<string, number>()
  for (const code of codes) {
    const name = session.source.card(code)?.real_name
    const from = level0.find((o) => session.source.card(o)?.real_name !== name)
    if (from) out.set(code, xpSpent(session, [{ out: from, in: code }]))
  }
  return out
}

/* The model is asked in English and answers in English with cards as [[code]]:
 * a separate translate step and names.ts put the player's language and the real
 * card names in, so the model never translates game terms or card names itself. */
export function systemPrompt(): string {
  return [
    'You recommend deck upgrades in Arkham Horror: The Card Game for players new to the game, after a scenario.',
    'An upgrade is a list of one-for-one swaps: remove one card from the deck ("out") and add one card ("in").',
    'Use only card codes from the tables you are given: "out" from DECK, "in" from CANDIDATES. Signature cards and weaknesses cannot be removed.',
    '',
    'XP rules (the app computes every cost itself):',
    '- Taking a card costs its level in XP, at least 1, so even a level-0 card costs 1 XP.',
    '- Exceptional cards cost double. A taboo list may add XP. Myriad copies are paid once.',
    '- Replacing a card with a higher level of the same name costs only the difference; the app lists those itself, so they are not in CANDIDATES and you must not suggest them.',
    '- "XP to swap in" in CANDIDATES is what the app charges for that card. Each swap must fit within XP AVAILABLE on its own.',
    '- "Resource cost" (DECK) is what a card costs to play during a scenario. It has nothing to do with XP.',
    '',
    'Answer in two parts, in this order:',
    '- "picks": the swaps, most important first, each only { out, in }.',
    '- "details": one entry per pick, in the same order as "picks".',
    '',
    'Writing:',
    '- Write "reason", "how" and alternative notes in plain English for someone new to the game.',
    '- Refer to every card ONLY as a placeholder with its code in double brackets, e.g. "[[01029]] hits hard", never by its name. Use only codes from the DECK and CANDIDATES tables (and the investigators named above).',
    '- Investigators are cards too: write the investigator and teammates as their placeholder (e.g. "[[01001]]"), never as a plain name like "Roland"; a plain name cannot be translated to the official one.',
    '- Do NOT write XP amounts or resource numbers in reason, how or notes: the app shows its own numbers next to your text.',
    '- Do not invent card stats or effects: use only what the tables say.',
    '- "reason": at most two sentences: why give up [[out]], and why [[in]] does better in that spot, for this investigator and team.',
    '- "how": one sentence on how to play [[in]].',
    '- "alternatives": up to two other DECK cards that could be removed for the same [[in]], each with a note of at most 12 words on when to remove that card instead. No reason for alternatives.',
  ].join('\n')
}

function investigatorBlock(ctx: PromptContext, cards: PromptCards): string {
  const c = cards.card(ctx.investigator.code)
  const lines = [`## Investigator: ${c?.real_name ?? ctx.investigator.name} (${ctx.investigator.code})`]
  if (c) {
    lines.push(`Class: ${classOf(c)}`, `Stats: ${stats(c)}`, `Ability and Elder Sign: ${plainText(c.real_text).replace(/\n/g, ' / ')}`)
    lines.push('Deckbuilding:', ...(c.deck_options ?? []).map((o) => `- ${optionText(o)}`))
    if (c.deck_requirements?.size) lines.push(`- Deck size ${c.deck_requirements.size}`)
  }
  if (ctx.trauma && (ctx.trauma.physical || ctx.trauma.mental)) lines.push(`Trauma: physical ${ctx.trauma.physical ?? 0}, mental ${ctx.trauma.mental ?? 0}`)
  return lines.join('\n')
}

function teamBlock(ctx: PromptContext, cards: PromptCards): string {
  if (!ctx.team?.length) return '## Team\nPlaying alone.'
  const rows = ctx.team.map((m) => {
    const c = cards.card(m.code)
    return [m.code, c?.real_name ?? m.name ?? m.code, c && classOf(c), c ? `W${c.skill_willpower} I${c.skill_intellect} C${c.skill_combat} A${c.skill_agility}` : '', c ? `${c.health}/${c.sanity}` : '']
  })
  return `## Team (other investigators)\n${table(['code', 'name', 'class', 'skills', 'health/sanity'], rows)}`
}

function campaignBlock(ctx: PromptContext): string {
  const c = ctx.campaign
  if (!c || (!c.name && !c.played && !c.next)) return '## Campaign\nUnknown.'
  return ['## Campaign', c.name && `Campaign: ${c.name}`, c.played && `Just played: ${c.played}`, `Next scenario: ${c.next ?? 'unknown'}`].filter(Boolean).join('\n')
}

function deckSummary(session: Session, cards: PromptCards): string {
  const count = (key: (c: RawCard) => string | null | undefined) => {
    const totals = new Map<string, number>()
    for (const [code, n] of Object.entries(session.prev.slots)) {
      const c = cards.card(code)
      const k = c && key(c)
      if (k) totals.set(k, (totals.get(k) ?? 0) + n)
    }
    return [...totals].map(([k, n]) => `${k} ${n}`).join(', ') || '-'
  }
  const fixed = Object.keys(session.prev.slots).filter((code) => cards.card(code)?.xp == null)
  return [
    '## Deck summary',
    `By type: ${count((c) => c.type_code)}`,
    `By slot (assets): ${count((c) => (c.type_code === 'asset' ? c.real_slot ?? 'no slot' : null))}`,
    `By class: ${count((c) => (c.xp == null ? null : classOf(c)))}`,
    `By level: ${count((c) => (c.xp == null ? null : c.xp === 0 ? 'level 0' : 'level 1+'))}`,
    `Signatures and weaknesses (fixed): ${fixed.map((code) => `${cards.card(code)?.real_name ?? code} (${code})`).join(', ') || 'none'}`,
  ].join('\n')
}

const CARD_COLUMNS = ['resource cost', 'class', 'type', 'slot', 'traits', 'skill icons', 'health/sanity (assets)', 'text']
const cardColumns = (c: RawCard) => [c.cost ?? '-', classOf(c), c.type_code, c.real_slot, c.real_traits, icons(c), soak(c), plainText(c.real_text)]

export function deckTable(session: Session, cards: PromptCards): string {
  const rows = Object.entries(session.prev.slots).map(([code, n]) => {
    const c = cards.card(code)
    return c ? [code, c.real_name, c.xp ?? 'fixed', n, ...cardColumns(c)] : [code, code, '-', n]
  })
  return `## DECK\n${table(['code', 'name', 'level', 'copies', ...CARD_COLUMNS], rows)}`
}

/* The first sentence of a card's text, at most `max` characters: enough to tell
 * candidates apart, while hundreds of them stay affordable to send. */
export function firstSentence(text: string | null | undefined, max = 120): string {
  const plain = plainText(text).replace(/\s*\n\s*/g, ' / ')
  const end = plain.search(/[.!?](\s|$)|\s\/\s/)
  const first = (end >= 0 ? plain.slice(0, end + 1) : plain).replace(/\s\/$/, '').trim()
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first
}

/* Compact: no resource cost or soak, text cut to its first sentence (the DECK table keeps all of it). */
export function candidateTable(codes: string[], xp: Map<string, number>, cards: PromptCards): string {
  const rows = codes.flatMap((code) => {
    const c = cards.card(code)
    return c ? [[code, c.real_name, c.xp, xp.get(code) ?? '-', classOf(c), c.type_code, c.real_slot, c.real_traits, icons(c), firstSentence(c.real_text)]] : []
  })
  return `## CANDIDATES (higher levels of cards already in the deck are left out: the app lists those itself; text is the first sentence only)\n${table(['code', 'name', 'level', 'XP to swap in', 'class', 'type', 'slot', 'traits', 'skill icons', 'text'], rows)}`
}

/* Candidates worth showing: not a higher level of a deck card, affordable. */
export function promptCandidates(session: Session, xp: Map<string, number>): string[] {
  const deckNames = new Set(Object.keys(session.prev.slots).map((c) => session.source.card(c)?.real_name))
  return session.pool.filter((code) => {
    const c = session.source.card(code)
    return c && !deckNames.has(c.real_name) && (xp.get(code) ?? Infinity) <= session.xp
  })
}

/* The candidates the prompt shows, with their XP: also what an answer may name. */
export function shownCandidates(session: Session): { codes: string[]; xp: Map<string, number> } {
  const xp = swapInXp(session, session.pool)
  return { codes: promptCandidates(session, xp), xp }
}

export function stablePrompt(ctx: PromptContext, session: Session, cards: PromptCards, shown = shownCandidates(session)): string {
  return [
    investigatorBlock(ctx, cards),
    teamBlock(ctx, cards),
    campaignBlock(ctx),
    ctx.guide ? `## Deck guide (from the deck's author)\n${ctx.guide.slice(0, 6000)}` : '',
    deckSummary(session, cards),
    deckTable(session, cards),
    candidateTable(shown.codes, shown.xp, cards),
  ].filter(Boolean).join('\n\n')
}

export function requestPrompt(ctx: PromptContext, session: Session): string {
  return [
    `XP AVAILABLE: ${session.xp}`,
    `DIRECTION: ${PRESET_TEXT[ctx.preset] ?? ctx.preset}`,
    ctx.note ? `PLAYER'S REQUEST: ${ctx.note}` : '',
    'Give 8 to 10 picks, most useful first, then their details in the same order.',
  ].filter(Boolean).join('\n')
}
