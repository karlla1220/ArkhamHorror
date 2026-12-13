/* The cards a campaign may draw on for upgrades: a main-cycle campaign (ids 01-13
 * are cycles 1-13) gets its own cycle and the earlier ones, so The Dunwich Legacy
 * offers Core + Dunwich. A Return to box counts with the cycle it returns to, as
 * an Investigator Expansion does (those of cycles 2-7 reprint the cycle's own codes;
 * 8-11 are their cycle's sets). Starter decks, side stories, promos, parallels and
 * deckbuilding expansions are outside every cycle and left out; any other campaign
 * (homebrew) keeps every card. */

import sets from '../data/sets.json'

// sets.json files every Return to box under cycle 50, as ArkhamDB does.
const RETURN_TO: Record<string, number> = { rtnotz: 1, rtdwl: 2, rtptc: 3, rttfa: 4, rttcu: 5 }

export function campaignCardPool(codes: string[], campaignId: string | undefined): string[] {
  const cycle = Number(campaignId)
  if (!Number.isInteger(cycle) || cycle < 1 || cycle > 13) return codes
  return codes.filter((code) => {
    const n = parseInt(code, 10)
    const set = sets.find((s) => n >= s.min && n <= s.max)
    return !!set && (RETURN_TO[set.code] ?? set.cycle) <= cycle
  })
}
