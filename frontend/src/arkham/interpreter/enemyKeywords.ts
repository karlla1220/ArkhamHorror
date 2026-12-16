import type { Modifier } from '@/arkham/types/Modifier'

/* An enemy's keywords, read from its printed card (CardDef.keywords) and the modifiers that
 * grant or remove one. Two readers: the skill-test screen (the ones that answer this test)
 * and the card view's guide (every one explained). Everything read here is backend state;
 * a Modifier or the magnifier's WireModifier both carry the `type` this needs. */

type HasType = { type: Modifier['type'] }

function named(modifiers: HasType[], tag: string): string[] {
  return modifiers.flatMap(({ type }) => {
    const { contents } = type as { tag: string; contents?: unknown }
    return type.tag === tag && typeof contents === 'string' ? [contents] : []
  })
}

/* The keywords the card view explains, in this order: how the enemy moves, how it answers
 * an attack or an evasion, how it engages, then the rest. Terms and rules are the rulebook's. */
export const GUIDED_KEYWORDS = [
  'Hunter', 'Patrol', 'Retaliate', 'Alert', 'Elusive', 'Aloof', 'Massive', 'Swarming', 'Relentless',
] as const
export type GuidedKeyword = (typeof GUIDED_KEYWORDS)[number]
export type GuidedKeywordRow = { keyword: GuidedKeyword; added: boolean; removed: boolean }

export function guidedKeywords(printed: string[], modifiers: HasType[]): GuidedKeywordRow[] {
  const added = named(modifiers, 'AddKeyword')
  const removed = named(modifiers, 'RemoveKeyword')
  return GUIDED_KEYWORDS.flatMap((keyword) =>
    printed.includes(keyword) || added.includes(keyword)
      ? [{ keyword, added: !printed.includes(keyword), removed: removed.includes(keyword) }]
      : [],
  )
}

/* The target enemy's keywords that answer this test. Mirrors the engine's conditions
 * (Arkham/Enemy/Runner.hs: Failed Fight / Failed Evade / HandleElusive): Retaliate needs a
 * ready enemy unless CanRetaliateWhileExhausted, Elusive a ready one, Alert attacks either way. */

export type TestKeyword = 'Retaliate' | 'Elusive' | 'Alert'
export type KeywordWhen = 'fail' | 'any'
export type KeywordOff = 'removed' | 'ignored' | 'exhausted'
export type SkillTestKeyword = { keyword: TestKeyword; when: KeywordWhen; off: KeywordOff | null }

const BY_ACTION: Record<string, { keyword: TestKeyword; when: KeywordWhen; ready: boolean; ignore?: string }[]> = {
  Fight: [
    { keyword: 'Retaliate', when: 'fail', ready: true, ignore: 'IgnoreRetaliate' },
    { keyword: 'Elusive', when: 'any', ready: true },
  ],
  Evade: [{ keyword: 'Alert', when: 'fail', ready: false, ignore: 'IgnoreAlert' }],
}

export function skillTestKeywords(
  action: string | null,
  printed: string[],
  exhausted: boolean,
  modifiers: HasType[],
): SkillTestKeyword[] {
  const added = named(modifiers, 'AddKeyword')
  const removed = named(modifiers, 'RemoveKeyword')
  const others = new Set(named(modifiers, 'OtherModifier'))
  return (BY_ACTION[action ?? ''] ?? []).flatMap(({ keyword, when, ready, ignore }) => {
    if (!printed.includes(keyword) && !added.includes(keyword)) return []
    const off: KeywordOff | null = removed.includes(keyword)
      ? 'removed'
      : ignore && others.has(ignore)
        ? 'ignored'
        : ready && exhausted && !(keyword === 'Retaliate' && others.has('CanRetaliateWhileExhausted'))
          ? 'exhausted'
          : null
    return [{ keyword, when, off }]
  })
}
