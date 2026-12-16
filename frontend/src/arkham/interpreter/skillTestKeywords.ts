import type { Modifier } from '@/arkham/types/Modifier'

/* The target enemy's keywords that answer this test, for the skill-test screen's guide.
 * Mirrors the engine's conditions (Arkham/Enemy/Runner.hs: Failed Fight / Failed Evade /
 * HandleElusive): Retaliate needs a ready enemy unless CanRetaliateWhileExhausted, Elusive
 * a ready one, Alert attacks either way. Everything read here is backend state. */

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
  modifiers: Modifier[],
): SkillTestKeyword[] {
  const named = (tag: string) =>
    modifiers.flatMap(({ type }) => {
      const { contents } = type as { tag: string; contents?: unknown }
      return type.tag === tag && typeof contents === 'string' ? [contents] : []
    })
  const added = named('AddKeyword')
  const removed = named('RemoveKeyword')
  const others = new Set(named('OtherModifier'))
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
