/* Where an enemy's art sits on its card. Nearly all have it at the foot, under the text; the ones
 * below are printed another way, and the card data does not say so: whatever cuts the art from a
 * card asks here (artCrop, the map's scene card, a kill's face-off). Found by looking at that cut of
 * every enemy card (723, 2026-12-19); add a new one here. */
export type EnemyArtPlace = 'foot' | 'top' | 'landscape'

const PLACES: Record<string, EnemyArtPlace> = {
  // Legs of Atlach-Nacha (The Circle Undone)
  '06349': 'top',
  '06350': 'top',
  // Cosmic Emissary (The Feast of Hemlock Vale): the Phantasm, the Miasma, the Brilliance, both faces
  '10663a': 'top',
  '10663b': 'top',
  '10664a': 'top',
  '10664b': 'top',
  '10665a': 'top',
  '10665b': 'top',
  // Cthulhu (The Drowned City): Hoary Wings, Fierce Visage, Wicked Claw, both faces
  '11702': 'top',
  '11702b': 'top',
  '11703': 'top',
  '11703b': 'top',
  '11704': 'top',
  '11704b': 'top',
  // Subject 8L-08 (The Blob That Ate Everything): a landscape card, art all over it
  '85037': 'landscape',
  '85038': 'landscape',
}

/** `card`: a card code (c06349) or the URL of its image or thumbnail. */
export function enemyArtPlace(card?: string | null): EnemyArtPlace {
  const code = card?.match(/([^/]+?)(\.\w+)?$/)?.[1].replace(/^c/, '') ?? ''
  return PLACES[code] ?? 'foot'
}

/* shortcut: the Korean images of the 'top' ones have the ordinary enemy frame laid over their art
 * (arkham-ko-cards), so the art is cut from the printed card; drop once those are baked right. */
export function enemyArtImage(url: string): string {
  return enemyArtPlace(url) === 'top' ? url.replace('/ko/cards/', '/cards/') : url
}
