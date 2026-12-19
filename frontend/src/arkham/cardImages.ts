import { cardImg, imgsrc } from '@/arkham/helpers'
import {
  cardArtReference,
  customCardArt,
  customCardDef,
  customCardFaceKnown,
  customCardPortrait,
  isCustomCardCode,
} from '@/arkham/customCards'
import type { CardDef } from '@/arkham/types/CardDef'
import type { Game } from '@/arkham/types/Game'
import type { Act } from '@/arkham/types/Act'
import type { Agenda } from '@/arkham/types/Agenda'
import type { Source } from '@/arkham/types/Source'
import { agendaIsBack } from '@/arkham/interpreter/agendaActAdvance'
import { sideFor } from '@/arkham/thumbs'
import { enemyArtPlace } from '@/arkham/enemyArt'

export function cardArt(cardCode: string, suffix: string = ''): string {
  return `${cardCode.replace(/^c/, '')}${suffix}`
}

export function cardImage(cardCode: string, suffix: string = ''): string {
  return cardImg(cardArt(cardCode, suffix))
}

// Where a printed card's art sits, as an object-position for crops that show the art only:
// an enemy is drawn at the foot of its card (but the few in enemyArt.ts), every other type near the top.
const ART_CROP: Record<string, string> = {
  enemy: '50% 92%',
  location: '50% 15%',
  treachery: '50% 10%',
  event: '50% 18%',
}

const ENEMY_CROP = { top: '50% 8%', landscape: '50% 45%' }

/** `card`: its code or its image's URL, which tells an enemy printed another way. */
export function artCrop(type?: string | null, card?: string | null): string {
  const place = type === 'enemy' ? enemyArtPlace(card) : 'foot'
  if (place !== 'foot') return ENEMY_CROP[place]
  return ART_CROP[type ?? ''] ?? '50% 22%'
}

// Square miniature seal crops (LogPart inline refs): centred on each card frame's
// illustration window so zoomed square thumbnails clear cost circles, crests, and text boxes.
const SEAL_ART_CROP: Record<string, string> = {
  enemy: '50% 80%',
  location: '50% 31%',
  treachery: '50% 24%',
  event: '50% 28%',
  skill: '52% 28%',
  asset: '52% 30%',
}

const ENEMY_SEAL_CROP = { top: '50% 20%', landscape: '50% 45%' }

export function sealArtCrop(type?: string | null, card?: string | null): string {
  const place = type === 'enemy' ? enemyArtPlace(card) : 'foot'
  if (place !== 'foot') return ENEMY_SEAL_CROP[place]
  return SEAL_ART_CROP[type ?? ''] ?? '52% 30%'
}

// A handful of acts and agendas end their id in a letter that disambiguates two
// printings rather than naming a side, so the generic strip-the-side rule below
// would resolve them onto a different card's front.
const RESOLVED_SIDE_OVERRIDES: Record<string, string> = {
  '03047a': '03047ab',
  '03047b': '03047bb',
  '03047c': '03047cb',
  '03276a': '03276ab',
  '03276b': '03276bb',
  '03279a': '03279ab',
  '03279b': '03279bb',
}

// The side an act or agenda was resolved on as it advanced past. Ids carry the
// side as a trailing letter (a/c/e/g are fronts) and every printed back shares
// the same `…b` art — including the four-sided Threads of Fate acts, where side
// d reuses side b's image.
export function resolvedSideArt(art: string): string {
  const base = art.replace(/^c/, '')
  return RESOLVED_SIDE_OVERRIDES[base] ?? `${base.replace(/[aceg]$/, '')}b`
}

export function cardHasDistinctBack(card: CardDef): boolean {
  return !!(
    card.doubleSided
    || card.otherSide
    || ['ActType', 'AgendaType', 'ScenarioType', 'InvestigatorType'].includes(card.cardType)
  )
}

export function cardFaceImages(card: CardDef): { front: string; back: string | null } {
  const backPrimary = !!(
    card.doubleSided
    && card.otherSide
    && /b$/.test(card.art)
    && card.otherSide.replace(/^c/, '') === card.art.replace(/b$/, '')
  )

  const front = card.cardType === 'LocationType' && card.doubleSided
    ? cardImg(`${card.art}b`)
    : cardImg(backPrimary ? card.otherSide!.replace(/^c/, '') : card.art)

  let back: string | null = null
  if (backPrimary) back = cardImg(card.art)
  else if (card.otherSide) back = cardImg(card.otherSide.replace(/^c/, ''))
  else if (['ActType', 'AgendaType', 'ScenarioType', 'InvestigatorType'].includes(card.cardType)) {
    back = cardImg(`${card.art.replace(/a$/, '')}b`)
  } else if (card.cardType === 'LocationType' && card.doubleSided) back = cardImg(card.art)
  else if (card.doubleSided) back = cardImg(`${card.art.replace(/a$/, '')}b`)

  return { front, back }
}

/* Both of these read the portrait through `customCardPortrait`, which answers
 * from a full def when the registry holds one and from a portrait-only entry
 * otherwise -- so a game row can draw a face without having bought the card. */
export function customInvestigatorUsesCardPortrait(cardCode: string, suffix: string = ''): boolean {
  if (!isCustomCardCode(cardCode)) return false
  if (!customCardFaceKnown(cardCode)) return false
  if (customCardPortrait(cardCode, suffix)) return false
  /* No portrait of its own, so the row draws the card's face instead -- but
   * only if there is a face to draw. A def that has been deleted has neither,
   * and falls through to the placeholder the way it did when the answer to
   * "is there a def" was simply no. */
  return !!customCardArt(cardCode)
}

export function portraitImage(cardCode: string, suffix: string = ''): string {
  // A custom investigator carries its own portraits; there is nothing for it
  // under the portrait directory.
  if (isCustomCardCode(cardCode)) {
    const portrait = customCardPortrait(cardCode, suffix)
    // A slot may name a printed investigator rather than carry its own image,
    // which here means that investigator's portrait, not their card.
    const reference = cardArtReference(portrait)
    if (reference) return imgsrc(`portraits/${reference}.jpg`)
    if (portrait) return portrait
    return cardImg(cardArt(cardCode, suffix))
  }

  return imgsrc(`portraits/${cardArt(cardCode, suffix)}.jpg`)
}

export { thumbOf } from '@/arkham/thumbs'

// The heights scripts/web-assets.mjs makes every printed portrait at (web/portraits/<h>/).
const PORTRAIT_SIDES = [60, 120, 240]

/* A portrait drawn small (a choice chip, the turn indicator, the map's minis): a web-sized copy
 * of the printed portrait, the one nearest above `px`, the portrait's full height as drawn in
 * CSS px (a 44 px square crop of one is 68 px tall). See sideFor. */
export function portraitThumb(cardCode: string, suffix: string, px: number): string {
  if (isCustomCardCode(cardCode)) return portraitImage(cardCode, suffix)
  return imgsrc(`web/portraits/${sideFor(PORTRAIT_SIDES, px)}/${cardArt(cardCode, suffix)}.jpg`)
}

// YithianForm, HomunculusForm, and ShatteredForm portraits use the
// investigator's own id (so each player keeps a distinct portrait), while every
// other form uses the underlying card code.
export function investigatorPortrait(
  game: Game,
  investigatorId: string,
  suffix: string = '',
  px?: number, // drawn height: a web-sized copy (portraitThumb) instead of the printed portrait
): string {
  const player = game.investigators?.[investigatorId]
  const code = (player?.form.tag === 'YithianForm' || player?.form.tag === 'HomunculusForm' || player?.form.tag === 'ShatteredForm')
    ? investigatorId
    : (player?.cardCode ?? investigatorId)
  return px ? portraitThumb(code, suffix, px) : portraitImage(code, suffix)
}

// Art code of an agenda. c03276a and c03279a flip to their own `b` side; other
// agendas drop the trailing `a` before appending `b`.
export function agendaCode(agenda: Pick<Agenda, 'id' | 'flipped' | 'sequence'>, back: boolean = agendaIsBack(agenda)): string {
  if (!back) return cardArt(agenda.id)
  if (['c03276a', 'c03279a'].includes(agenda.id)) return cardArt(agenda.id, 'b')
  return cardArt(agenda.id.replace(/a$/, ''), 'b')
}

const ACT_BACK_IS_CARD = ['c05286a', 'c05288a', 'c10607a']

// Art code of an act's current side.
export function actCode(act: Pick<Act, 'id' | 'sequence'>): string {
  const side = act.sequence.side.toLowerCase().replace('a', '')
  // No act id's trailing letter names the side it shows: it is the front's `a` (c03321a -> 03321ab)
  // or a version (c03047b, The Stranger v.b -> 03047bb), so the side is always appended.
  const sidePart = side
  // These acts' backs are other cards, the act's own code with `b` (cdOtherSide): an enemy, Anette Mason 05286b.
  let newId = side === 'b' && ACT_BACK_IS_CARD.includes(act.id) ? act.id.slice(1, -1) : act.id.replace(/^c/, '')
  if (sidePart === 'd') newId = newId.replace(/c$/, '')
  if (sidePart === 'f') newId = newId.replace(/e$/, '')
  if (sidePart === 'h') newId = newId.replace(/g$/, '')
  const numeric = parseInt(newId, 10)
  // Threads of Fate acts are four-sided; side d reuses side b's art.
  if (numeric >= 4117 && numeric <= 4140) {
    return `${newId}${sidePart.replace(/[ace]/, '').replace(/[df]/, 'b')}`
  }
  if (numeric >= 53029 && numeric <= 53036) {
    return `${newId}${sidePart.replace(/[g]/, '').replace(/[h]/, 'b')}`
  }
  return `${newId}${sidePart}`
}

// Resolves an in-game Source to the art code used for its card image.
// Returns null when the source has no associated card art or the referenced
// entity is no longer in play.
export function sourceCardCode(source: Source, game: Game): string | null {
  if (source.sourceTag === 'ProxySource') return sourceCardCode(source.source, game)

  if (source.tag === 'AbilitySource') {
    const [inner] = source.contents as unknown as [Source, number]
    return sourceCardCode(inner, game)
  }

  if (source.tag === 'LocationSource') {
    const location = game.locations[source.contents as string]
    if (!location) return null
    return cardArt(location.cardCode, location.revealed ? '' : 'b')
  }

  if (source.tag === 'AssetSource') {
    const asset = game.assets[source.contents as string]
    if (!asset) return null
    if (asset.flipped) {
      if (asset.cardCode === 'c90052') return '90052b'
      return null
    }
    const mutated = asset.mutated ? `_${asset.mutated}` : ''
    return cardArt(asset.cardCode, mutated)
  }

  if (source.tag === 'TreacherySource') {
    const treachery = game.treacheries[source.contents as string]
    return treachery ? cardArt(treachery.cardCode) : null
  }

  if (source.tag === 'EnemySource') {
    const enemy = game.enemies[source.contents as string]
    if (!enemy) return null
    return cardArt(enemy.cardCode, enemy.flipped ? 'b' : '')
  }

  if (source.tag === 'EventSource') {
    const event = game.events[source.contents as string]
    if (!event) return null
    const mutated = event.mutated ? `_${event.mutated}` : ''
    return cardArt(event.cardCode, mutated)
  }

  if (source.tag === 'InvestigatorSource') {
    return cardArt(source.contents as string)
  }

  if (source.tag === 'AgendaSource') {
    const id = source.contents as string
    const agenda = game.agendas[id]
    return agenda ? agendaCode(agenda) : id.replace(/^c/, '')
  }

  if (source.tag === 'ActSource') {
    return (source.contents as string).replace(/^c/, '')
  }

  return null
}
