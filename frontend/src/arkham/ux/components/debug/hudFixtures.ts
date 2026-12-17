/* Protocol fixtures for the dev HUD gallery (Game.vue `?hudFixture`) and
 * tests/protocolFixtures.test.mjs. `samples.json` is written by the backend's
 * `arkham-api --ux-tool ui-fixtures` (`make ui-fixtures`): one real Aeson-encoded sample per
 * constructor of Question, UI, AbilityType and Target, with marker ids that
 * `rebindFixture` swaps for entities on the board being drawn. */
import type { Game } from '@/arkham/types/Game'
import { toCardContents } from '@/arkham/types/Card'

type Json = any // eslint-disable-line @typescript-eslint/no-explicit-any
type Section = { tags: string[]; samples: Json[] }
export type ProtocolSamples = { question: Section; ui: Section; abilityType: Section; target: Section }
export type FixtureEntry = { name: string; question: Json }

const mark = (n: string) => `00000000-0000-4000-8000-0000000000${n}`

/** Every gallery/test case: each Question (choices = one of every UI), each UI
 * alone, each AbilityType in a player window and a trigger window, each Target
 * behind a TargetLabel. */
export function fixtureEntries(samples: ProtocolSamples): FixtureEntry[] {
  const entries: FixtureEntry[] = []
  samples.question.samples.forEach((q, i) => entries.push({ name: `Question/${samples.question.tags[i]}`, question: q }))
  samples.ui.samples.forEach((ui, i) =>
    entries.push({ name: `UI/${samples.ui.tags[i]}`, question: { tag: 'ChooseOne', choices: [ui] } }),
  )
  const abilityLabel = samples.ui.samples.find((ui) => ui.tag === 'AbilityLabel')
  const targetLabel = samples.ui.samples.find((ui) => ui.tag === 'TargetLabel')
  samples.abilityType.samples.forEach((type, i) => {
    const choice = { ...abilityLabel, ability: { ...abilityLabel.ability, type } }
    for (const window of ['PlayerWindowChooseOne', 'WindowChooseOne']) {
      entries.push({ name: `AbilityType/${samples.abilityType.tags[i]}@${window}`, question: { tag: window, choices: [choice] } })
    }
  })
  samples.target.samples.forEach((target, i) =>
    entries.push({ name: `Target/${samples.target.tags[i]}`, question: { tag: 'ChooseOne', choices: [{ ...targetLabel, target }] } }),
  )
  return entries
}

/** Swap the generator's marker ids for this board's entities, so prompts point
 * at things that exist. A marker with nothing to stand for stays as it is. */
export function rebindFixture(question: Json, game: Game, playerId: string): Json {
  const investigator = Object.values(game.investigators ?? {}).find((i) => i.playerId === playerId)
  const enemies = Object.values(game.enemies ?? {})
  const engaged = enemies.find((e) => JSON.stringify(e.placement ?? '').includes(investigator?.id ?? '\0'))
  const firstKey = (o: object | undefined) => Object.keys(o ?? {})[0]
  const hand = investigator?.hand?.[0]
  const ids: Record<string, string | undefined> = {
    'c@investigator': investigator?.id,
    'c@act': firstKey(game.acts),
    'c@agenda': firstKey(game.agendas),
    [mark('e1')]: (engaged ?? enemies[0])?.id,
    [mark('11')]: investigator?.location ?? firstKey(game.locations),
    [mark('a1')]: Object.values(game.assets ?? {}).find((a) => a.controller === investigator?.id)?.id ?? firstKey(game.assets),
    [mark('e2')]: firstKey(game.events),
    [mark('51')]: firstKey(game.skills),
    [mark('71')]: firstKey(game.treacheries),
    [mark('c1')]: hand ? toCardContents(hand).id : undefined,
    [mark('b1')]: playerId,
  }
  let text = JSON.stringify(question)
  for (const [from, to] of Object.entries(ids)) {
    if (to) text = text.replaceAll(JSON.stringify(from), JSON.stringify(to))
  }
  return JSON.parse(text)
}
