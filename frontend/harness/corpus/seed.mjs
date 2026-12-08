// Make random-walk seeds: one game per scenario with random fixture decks,
// decks and scenario settings answered over HTTP (deck answers need the
// database, and only a real answer saves a step to resume from), then exported.
//
//   HARNESS_API_BASE=http://127.0.0.1:8080/api/v1 \
//     node harness/corpus/seed.mjs <outDir> [--players N] <scenarioId>...
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { api } from '../lib/api.mjs'
import { ensureLogin } from '../flows/login.mjs'
import { createGame } from '../flows/newGame.mjs'
import { loadRandomDeck } from '../flows/randomDeck.mjs'

const args = process.argv.slice(2)
const pAt = args.indexOf('--players')
const players = pAt >= 0 ? Number(args.splice(pAt, 2)[1]) : 1
const [outDir, ...scenarios] = args
if (!outDir || scenarios.length === 0) {
  console.error('usage: node harness/corpus/seed.mjs <outDir> [--players N] <scenarioId>...')
  process.exit(2)
}

await ensureLogin()
for (const scenarioId of scenarios) {
  try {
    const game = await createGame({ scenarioId, playerCount: players, campaignName: `seed ${scenarioId}` })
    // Answer deck and settings asks until the game moves past them. Deck answers save no step,
    // so only once a later answer has does the export hold a queue a headless run can resume.
    // A deck the scenario refuses (taken investigator, unsupported card) gets another try.
    for (let attempt = 0; attempt < players * 6 + 4; attempt++) {
      const { game: g } = await api.fetchGame(game.id)
      const asks = Object.entries(g.question ?? {})
      const deckSeat = asks.find(([, q]) => q.tag === 'ChooseDeck')
      if (deckSeat) {
        const deck = await loadRandomDeck({ attempts: 10 })
        await api.update(game.id, { tag: 'DeckAnswer', deckId: deck.id, playerId: deckSeat[0], overlay: null }).catch((e) => console.error(`  deck refused: ${e.message.slice(0, 120)}`))
      } else if (asks.some(([, q]) => q.tag === 'PickScenarioSettings')) {
        await api.update(game.id, { tag: 'StandaloneSettingsAnswer', contents: [] })
      } else break
    }
    const file = join(outDir, `${scenarioId}-${players}p.json`)
    writeFileSync(file, JSON.stringify(await api.exportGame(game.id)))
    console.log(`seeded ${scenarioId} (${players}p) -> ${file}`)
  } catch (e) {
    console.error(`skip ${scenarioId}: ${e.message.slice(0, 200)}`)
  }
}
