#!/usr/bin/env node
// Every question a scenario's resolution asks, shot on a phone and a desktop, per resolution.
// For each scenario: a fresh 1-player game is played to its first turn, then a resolution is
// forced with the debug raw message (ScenarioResolution NoResolution / Resolution n). Each
// question the resolution then asks is shot in both windows and answered with its first choice,
// until none is left (or a deck upgrade, which wants a deck). What each window showed (its
// surface) and the question's shape go to shots.json; index.html lays them out.
//   node harness/e2e/resolution-shots.mjs --base http://localhost:8301 [--out dir] 01104 12105 ...
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureLogin } from '../flows/login.mjs'
import { createGame } from '../flows/newGame.mjs'
import { loadRandomDeck } from '../flows/randomDeck.mjs'
import { api, request } from '../lib/api.mjs'
import { openTable } from './table.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const base = opt('base')
const outDir = resolve(opt('out', resolve(here, 'out', 'resolutions')))
const scenarios = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
if (!base || scenarios.length === 0) {
  console.error('usage: node harness/e2e/resolution-shots.mjs --base <url> <scenarioId>...')
  process.exit(2)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const RESOLUTIONS = [null, 1, 2, 3, 4]
const DEVICES_SHOT = ['phone', 'desktop']

const shapeOf = (q) => {
  const tags = []
  for (let x = q; x && x.tag; x = x.question) tags.push(x.tag)
  return tags.join('>')
}
const leaf = (q) => (q?.question ? leaf(q.question) : q)
const labelOf = (q) => {
  for (let x = q; x && x.tag; x = x.question) if (x.label && x.label !== '@none') return x.label
  return leaf(q)?.flavorText?.title ?? null
}

async function setupGame(token, scenarioId) {
  const game = await createGame({ scenarioId, playerCount: 1, campaignName: `resolution ${scenarioId}` })
  const read = async () => (await api.fetchGame(game.id)).game
  for (let i = 0; i < 60; i++) {
    const g = await read()
    const [pid, q] = Object.entries(g.question ?? {})[0] ?? []
    if (!pid) { await sleep(300); continue }
    if (q.tag === 'ChooseDeck') {
      const deck = await loadRandomDeck({ attempts: 10 })
      await api.update(game.id, { tag: 'DeckAnswer', deckId: deck.id, playerId: pid, overlay: null }).catch(() => {})
    } else if (q.tag === 'PickScenarioSettings') {
      await api.update(game.id, { tag: 'StandaloneSettingsAnswer', contents: [] })
    } else if (leaf(q)?.tag === 'PlayerWindowChooseOne') {
      return game.id
    } else {
      const iid = Object.values(g.investigators ?? {}).find((v) => v.playerId === pid)?.id ?? null
      await api.answer(game.id, 0, iid).catch(() => {})
    }
    await sleep(250)
  }
  throw new Error('setup did not reach the first turn')
}

async function main() {
  const token = await ensureLogin()
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const shots = []
  for (const scenarioId of scenarios) {
    for (const res of RESOLUTIONS) {
      const resName = res === null ? 'NoResolution' : `R${res}`
      let gameId
      try {
        gameId = await setupGame(token, scenarioId)
      } catch (e) {
        console.log(`${scenarioId} ${resName}: setup failed (${e.message.slice(0, 100)})`)
        continue
      }
      const message = { tag: 'ScenarioResolution', contents: res === null ? { tag: 'NoResolution' } : { tag: 'Resolution', contents: res } }
      const before = JSON.stringify((await api.fetchGame(gameId)).game.question ?? {})
      try {
        await request('PUT', `arkham/games/${gameId}/raw`, { token, body: { gameMessage: message } })
      } catch (e) {
        console.log(`${scenarioId} ${resName}: refused (${e.message.slice(0, 100)})`)
        continue
      }
      const tables = {}
      for (const d of DEVICES_SHOT) tables[d] = await openTable({ base, gameId, device: d, seats: [{ name: 'harness', token }] })
      let last = before
      for (let step = 1; step <= 12; step++) {
        let g
        for (let t = 0; t < 40; t++) {
          g = (await api.fetchGame(gameId)).game
          const now = JSON.stringify(g.question ?? {})
          if (now !== last || g.gameState?.tag === 'IsOver') break
          await sleep(250)
        }
        last = JSON.stringify(g.question ?? {})
        const asks = Object.entries(g.question ?? {})
        if (asks.length === 0) {
          console.log(`${scenarioId} ${resName}: done after ${step - 1} (${g.gameState?.tag})`)
          break
        }
        if (step === 1 && last === before) {
          console.log(`${scenarioId} ${resName}: the resolution asked nothing new`)
          break
        }
        const [pid, q] = asks[0]
        const row = { scenarioId, resolution: resName, step, shape: shapeOf(q), label: labelOf(q), choices: (leaf(q)?.choices ?? []).map((c) => c.tag), inResolution: Boolean(g.mode?.That?.inResolution ?? g.scenario?.inResolution), files: {}, surfaces: {} }
        for (const d of DEVICES_SHOT) {
          const page = tables[d].seats.harness.page
          await page.goto(`${base}/#/games/${gameId}`)
          await page.waitForSelector('.game-main, .campaign, main', { timeout: 30000 }).catch(() => {})
          await sleep(3500)
          const file = `${scenarioId}-${resName}-${String(step).padStart(2, '0')}-${d}.png`
          await page.screenshot({ path: resolve(outDir, file) })
          row.files[d] = file
          const screen = await tables[d].read('harness').catch(() => null)
          const modals = await tables[d].modals('harness').catch(() => [])
          row.surfaces[d] = [...(screen?.surfaces ?? []).map((s) => s.kind), ...modals.map((m) => m.kind)].join('+') || (screen?.playback ? 'playback' : 'board')
        }
        shots.push(row)
        console.log(`${scenarioId} ${resName} ${step}. ${row.shape} ${row.label ?? ''} → ${row.surfaces.phone} / ${row.surfaces.desktop}`)
        if (leaf(q)?.tag === 'ChooseUpgradeDeck' || leaf(q)?.tag === 'ContinueCampaign') break
        const iid = Object.values(g.investigators ?? {}).find((v) => v.playerId === pid)?.id ?? null
        // A refused answer (the engine failed on it) asks the same again: note it and stop this run.
        const refused = await api.answer(gameId, 0, iid).then(() => null, (e) => e.message.slice(0, 80))
        if (refused) {
          row.refused = refused
          console.log(`  answer refused: ${refused}`)
          break
        }
      }
      for (const d of DEVICES_SHOT) await tables[d].close()
      writeFileSync(resolve(outDir, 'shots.json'), JSON.stringify(shots, null, 1))
    }
  }
  writeFileSync(resolve(outDir, 'shots.json'), JSON.stringify(shots, null, 1))
  console.log(`${shots.length} questions shot — ${outDir}`)
}
await main()
