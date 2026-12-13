/* The cards a campaign may draw on for upgrades: a main-cycle campaign (ids 01-13
 * are cycles 1-13) gets its own cycle and the earlier ones, so The Dunwich Legacy
 * offers Core + Dunwich. Starter decks, Return to, side stories, promos, parallels
 * and deckbuilding expansions are outside every cycle and left out; any other
 * campaign (homebrew) keeps every card. */

import sets from '../data/sets.json'

export function campaignCardPool(codes: string[], campaignId: string | undefined): string[] {
  const cycle = Number(campaignId)
  if (!Number.isInteger(cycle) || cycle < 1 || cycle > 13) return codes
  return codes.filter((code) => {
    const n = parseInt(code, 10)
    const set = sets.find((s) => n >= s.min && n <= s.max)
    return !!set && set.cycle <= cycle
  })
}
