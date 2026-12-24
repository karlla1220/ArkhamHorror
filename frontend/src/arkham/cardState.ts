import { enemyHealthReading } from '@/arkham/enemyHealth'
import { assetWillBeDefeated } from '@/arkham/assetDefeat'
import { isUnvaluedCalculation } from '@/arkham/types/Calculation'
import { describeModifier, enemyStatReadings, locationShroudReading, presentableModifiers, type StatReading } from '@/arkham/modifierDisplay'
import { asCardCode } from '@/arkham/types/Card'
import type { Asset } from '@/arkham/types/Asset'
import type { ChaosToken } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import type { ArkhamKey } from '@/arkham/types/Key'
import type { Modifier } from '@/arkham/types/Modifier'
import type { Seal } from '@/arkham/types/Seal'
import type { Token } from '@/arkham/types/Token'

/** Health or sanity left of what the card can take now; `max` null: it has no such value. */
export type Meter = { left: number; max: number | null; taken: number; changed: boolean }

/* What is on a card in play besides its print, for the enlarged card (CardBadges: the card view and
 * the hover preview). Read from the game alone, and only what its board card already shows every
 * seat: cards under it are a count. */
export type CardState = {
  kind: 'enemy' | 'asset' | 'location' | 'story' | 'other'
  code: string
  /** Its front is shown, so what its print says sits where the print puts it. */
  front: boolean
  health: Meter | null
  sanity: Meter | null
  /** A revealed place's shroud (null: none) and the clues on it now. */
  place: { shroud: number | null; clues: number } | null
  /** Every other token on it. */
  tokens: [Token, number][]
  exhausted: boolean
  doomed: boolean
  jammed: boolean
  lit: boolean
  flood: 'PartiallyFlooded' | 'FullyFlooded' | null
  breaches: number
  under: number
  sealed: ChaosToken[]
  keys: ArkhamKey[]
  seals: Seal[]
  attached: { id: string; code: string }[]
  /** Printed numbers the game has changed, but for those `health`, `sanity` and `place` already give. */
  stats: StatReading[]
  /** What else is done to it, which no number above tells. */
  modifiers: Modifier[]
}

export const meter = (max: number | null, printed: number | null, taken: number): Meter | null =>
  max === null && taken <= 0 ? null : { left: max === null ? 0 : Math.max(0, max - taken), max, taken, changed: max !== printed }

/** As the seat reads it (settings.showDamageTaken): what it took of its limit, or what is left of it. */
export const meterText = (m: Meter, showTaken: boolean) =>
  m.max === null ? `${m.taken}` : `${showTaken ? m.taken : m.left}/${m.max}`

/** An asset's health and sanity: damage and healing being assigned count, as on the board. */
export const assetMeters = (asset: Asset) => ({
  health: meter(asset.modifiedHealth ?? asset.health, asset.printedHealth ?? asset.health, (asset.tokens.Damage ?? 0) + asset.assignedHealthDamage - asset.assignedHealthHeal),
  sanity: meter(asset.modifiedSanity ?? asset.sanity, asset.printedSanity ?? asset.sanity, (asset.tokens.Horror ?? 0) + asset.assignedSanityDamage - asset.assignedSanityHeal),
})

export function cardState(game: Game, id: string): CardState | null {
  const enemy = game.enemies?.[id]
  const asset = game.assets?.[id]
  const location = game.locations?.[id]
  const story = game.stories?.[id]
  const entity = enemy ?? asset ?? location ?? story ?? game.treacheries?.[id] ?? game.events?.[id] ?? game.skills?.[id] ?? game.scarletKeys?.[id]
  if (!entity) return null
  const e = entity as Partial<typeof enemy & typeof asset & typeof location>

  const onIt = (ids: string[] | undefined, table: Record<string, { cardCode?: string; art?: string; cardId?: string; placement?: { tag: string } | null }> | undefined) =>
    (ids ?? []).flatMap((x) => {
      const a = table?.[x]
      // A place lists what merely stands in it too; only what is attached to it is on it.
      if (!a || (location && a.placement?.tag !== 'AttachedToLocation')) return []
      const card = a.cardId ? game.cards?.[a.cardId] : undefined
      const code = a.cardCode ?? a.art ?? (card ? asCardCode(card) : undefined)
      return code ? [{ id: x, code }] : []
    })

  const tokens = (Object.entries(e.tokens ?? {}) as [Token, number][]).filter(([, n]) => n > 0)
  const enemyHealth = enemy ? enemyHealthReading(enemy) : null
  const place = location && location.revealed && !location.enemyLocation
    ? { shroud: location.modifiedShroud, clues: location.tokens.Clue ?? 0 }
    : null
  const told = new Set<Token>([
    ...(enemy || asset ? ['Damage' as const] : []),
    ...(asset ? ['Horror' as const] : []),
    ...(place ? ['Clue' as const] : []),
  ])
  const soaks = asset ? assetMeters(asset) : null
  return {
    kind: enemy ? 'enemy' : asset ? 'asset' : location ? 'location' : story ? 'story' : 'other',
    code: e.cardCode ?? '',
    front: location ? !!place : !e.flipped,
    health: enemyHealth && enemy
      // As its health on the map: damage still to land is not taken off yet.
      ? meter(enemyHealth.max, enemy.printedHealth, enemyHealth.dealt)
      : soaks?.health ?? null,
    sanity: soaks?.sanity ?? null,
    place,
    tokens: tokens.filter(([t]) => !told.has(t)),
    exhausted: !!e.exhausted,
    doomed: !!asset && assetWillBeDefeated(asset),
    jammed: asset?.rifleStatus === 'Jammed',
    lit: location?.brazier === 'Lit',
    flood: location?.floodLevel && location.floodLevel !== 'Unflooded' ? location.floodLevel : null,
    breaches: location?.breaches?.contents ?? 0,
    under: e.cardsUnderneath?.length ?? 0,
    sealed: [...(e.sealedChaosTokens ?? []), ...(location?.placedChaosTokens ?? [])],
    keys: e.keys ?? [],
    seals: location?.seals ?? [],
    attached: [
      ...onIt(e.treacheries, game.treacheries),
      ...onIt(asset?.assets ?? enemy?.assets, game.assets),
      ...onIt(e.enemies, game.enemies),
      ...onIt(e.events, game.events),
      ...onIt(enemy?.skills, game.skills),
      ...onIt(enemy?.stories, game.stories),
      ...onIt(e.scarletKeys, game.scarletKeys),
    ],
    stats: enemy
      ? enemyStatReadings(enemy, { fight: isUnvaluedCalculation(enemy.fight), health: true, evade: isUnvaluedCalculation(enemy.evade) })
      : location && !place ? locationShroudReading(location) : [],
    modifiers: presentableModifiers(e.modifiers).filter((m) => describeModifier(m).group !== 'stats'),
  }
}
