import { formatContent } from '@/arkham/helpers'
import { chaosTokenImage, customTokenKey, type TokenFace } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import {
  chaosTokenEffectKey,
  symbolChaosTokenFaces,
  usesHardExpertReference,
  type Scenario,
} from '@/arkham/types/Scenario'
import { chaosTokenEffectParts, type ChaosTokenFaceEffect } from '@/arkham/types/SkillTest'
import type { ArkhamDBCard } from '@/stores/dbCards'

export interface ScenarioSymbolTokenCardEffect {
  name: string | null
  value: string | null
  text: string | null
  applied: boolean
}

export interface ScenarioSymbolTokenEntry {
  face: TokenFace
  count: number
  image: string
  effectHtml: string | null
  liveEffects: ScenarioSymbolTokenCardEffect[]
}

export interface DbCardLookup {
  getDbCard: (code: string) => ArkhamDBCard | null | undefined
}

const ARKHAMDB_TOKEN_PREFIXES: Array<{ regex: RegExp; face: TokenFace }> = [
  { regex: /^\[skull\]\s*:?\s*/i, face: 'Skull' },
  { regex: /^\[cultist\]\s*:?\s*/i, face: 'Cultist' },
  { regex: /^\[tablet\]\s*:?\s*/i, face: 'Tablet' },
  { regex: /^\[elder_thing\]\s*:?\s*/i, face: 'ElderThing' },
]

function normalizeArkhamDbText(raw: string): string {
  return raw
    .replace(/\[\[([^\]]+)\]\]/g, '<em>$1</em>')
    .replace(/\[action\]/gi, '{action}')
    .replace(/\[free\]/gi, '{fast}')
    .replace(/\[fast\]/gi, '{fast}')
    .replace(/\[reaction\]/gi, '{reaction}')
    .replace(/\[willpower\]/gi, '{willpower}')
    .replace(/\[intellect\]/gi, '{intellect}')
    .replace(/\[combat\]/gi, '{combat}')
    .replace(/\[agility\]/gi, '{agility}')
    .replace(/\[wild\]/gi, '{wild}')
    .replace(/\[skull\]/gi, '{skull}')
    .replace(/\[cultist\]/gi, '{cultist}')
    .replace(/\[tablet\]/gi, '{tablet}')
    .replace(/\[elder_thing\]/gi, '{elderThing}')
    .replace(/\[elder_sign\]/gi, '{elderSign}')
    .replace(/\[auto_fail\]/gi, '{autoFail}')
    .replace(/\[bless\]/gi, '{bless}')
    .replace(/\[curse\]/gi, '{curse}')
    .replace(/\[frost\]/gi, '{frost}')
    .replace(/\[per_investigator\]/gi, '{perPlayer}')
}

/**
 * Parses ArkhamDB scenario reference `text` / `back_text` lines into a face->effect map.
 * Used as fallback when a scenario's locale scope has not been fetched yet.
 */
export function parseScenarioReferenceLines(text: string | null | undefined): Partial<Record<TokenFace, string>> {
  if (!text) return {}
  const result: Partial<Record<TokenFace, string>> = {}
  const lines = text.split(/\r?\n/)
  let activeFace: TokenFace | null = null

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    let matched = false
    for (const { regex, face } of ARKHAMDB_TOKEN_PREFIXES) {
      if (regex.test(line)) {
        const body = line.replace(regex, '').trim()
        result[face] = body
        activeFace = face
        matched = true
        break
      }
    }
    if (!matched && activeFace) {
      // Continuation line of a multi-line token rule (ignore difficulty header lines)
      if (!/^(easy|standard|hard|expert|쉬움|보통|어려움|전문가)\b/i.test(line)) {
        result[activeFace] = `${result[activeFace]} ${line}`
      }
    }
  }

  return result
}

/**
 * Builds the always-available strategic scenario symbol token reference:
 * - Counts how many of each symbol token are currently in the chaos bag
 * - Resolves localized effect text (scenario locale key primary, ArkhamDB reference card fallback)
 * - Merges live dynamic card overrides from `game.skillTest.valueBreakdown` when a skill test is active
 */
export function buildScenarioSymbolTokenReference(
  game: Game,
  scenario: Scenario | null | undefined,
  dbCards: DbCardLookup | null | undefined,
  t: (key: string, params?: Record<string, unknown>) => string,
  te?: (key: string) => boolean,
): ScenarioSymbolTokenEntry[] {
  if (!scenario) return []

  // Count tokens in the chaos bag plus any currently revealed during a skill test
  // (deduplicated by token id) so the strategic reference total does not drop mid-test.
  const seenIds = new Set<string>()
  const allActiveTokens = [
    ...(scenario.chaosBag?.chaosTokens ?? []),
    ...(game.skillTestChaosTokens ?? []),
  ]
  const countByFace = new Map<TokenFace, number>()
  for (const tk of allActiveTokens) {
    if (tk.id && seenIds.has(tk.id)) continue
    if (tk.id) seenIds.add(tk.id)
    countByFace.set(tk.face, (countByFace.get(tk.face) ?? 0) + 1)
  }

  const cardEffectsByFace = new Map<TokenFace, ChaosTokenFaceEffect[]>()
  for (const entry of game.skillTest?.valueBreakdown?.tokens ?? []) {
    if (entry.effects.length > 0) {
      cardEffectsByFace.set(entry.face, entry.effects)
    }
  }

  // Fallback parse from ArkhamDB scenario reference card
  const refCode = (scenario.reference || scenario.id || '').replace(/^c/, '')
  const refCard = refCode && dbCards ? dbCards.getDbCard(refCode) : undefined
  const refRawText = refCard
    ? (usesHardExpertReference(scenario) ? (refCard.back_text || refCard.text) : refCard.text)
    : null
  const fallbackMap = parseScenarioReferenceLines(refRawText)

  const customFaces = Array.from(countByFace.keys()).filter((f) => customTokenKey(f) !== null)
  const orderedFaces: TokenFace[] = [
    ...(symbolChaosTokenFaces as readonly TokenFace[]),
    ...customFaces,
  ]

  const entries: ScenarioSymbolTokenEntry[] = []
  for (const face of orderedFaces) {
    const count = countByFace.get(face) ?? 0
    let effectHtml: string | null = null

    const i18nKey = chaosTokenEffectKey(scenario, face)
    if (i18nKey) {
      const exists = te ? te(i18nKey) : true
      if (exists) {
        const translated = t(i18nKey)
        if (translated && translated !== i18nKey) {
          effectHtml = formatContent(translated)
        }
      }
    }

    if (!effectHtml && fallbackMap[face]) {
      effectHtml = formatContent(normalizeArkhamDbText(fallbackMap[face]!))
    }

    const liveEffects: ScenarioSymbolTokenCardEffect[] = (cardEffectsByFace.get(face) ?? []).map(
      (eff) => {
        const { value, text } = chaosTokenEffectParts(eff, t)
        return {
          name: eff.name,
          value,
          text: text === null ? null : formatContent(text),
          applied: eff.applied,
        }
      },
    )

    if (count > 0 || effectHtml || liveEffects.length > 0) {
      entries.push({
        face,
        count,
        image: chaosTokenImage(face),
        effectHtml,
        liveEffects,
      })
    }
  }

  return entries
}
