/* The scenario's encounter-set icon, the emblem the top bar shows for it. The icons live in
 * img/arkham/encounter-sets (served from the asset host, like card art) and are named after the
 * set: mostly the reference card's encounter_code with hyphens, these few by another name. A set
 * with no icon (Relics of the Past, Enthralling Encore, homebrew) fails to load, and the caller
 * falls back to the reference card. */
const FILE_BY_ENCOUNTER_CODE: Record<string, string> = {
  bayou: 'the-bayou',
  essex_county_express: 'the-essex-county-express',
  eztli: 'the-doom-of-eztli',
  return_to_a_phantom_of_truth: 'return-to-the-phantom-of-truth',
  return_to_pillars_of_judgment: 'return-to-pillars-of-judgement',
  return_to_the_city_of_archives: 'return-to-city-of-archives',
  tentacles: 'the-devourer-below',
  the_city_of_archives: 'city-of-archives',
  the_doom_of_arkham_part_1: 'the-doom-of-arkham-part-i',
  the_doom_of_arkham_part_2: 'the-doom-of-arkham-part-ii',
  the_eternal_slumber: 'eternal-slumber',
  the_lair_of_dagon: 'lair-of-dagon',
  the_nights_usurper: 'nights-usurper',
  the_pit_of_despair: 'grotto-of-despair',
  the_vanishing_of_elina_harper: 'disappearance-of-elina-harper',
  torch: 'the-gathering',
  where_the_gods_dwell: 'where-gods-dwell',
  wilds: 'the-untamed-wilds',
}

/** The icon's path under img/arkham (for imgsrc), or null when the card names no set. */
export function scenarioSetIconPath(encounterCode: string | null | undefined): string | null {
  if (!encounterCode) return null
  return `encounter-sets/${FILE_BY_ENCOUNTER_CODE[encounterCode] ?? encounterCode.replace(/_/g, '-')}.png`
}
