// Triage captured game states (PublicGame JSON, one per file) through the real
// frontend decoder and ActionHub interpreter.
//
//   node harness/corpus/triage.mjs <dir>... [--index <index.json>] [--view]
//
// Sources: `arkham-api --ux-tool dump-dir`, the spec-suite question hook, the
// random walker. Per seat with a question it builds a signature (question
// shape + every choice kind and the HUD slot it lands in + window/focus), and
// reports decode failures, choices the HUD drops, ability choices that
// fall back, and abilities on a screen that does not draw them (surfaceDrawsAbilities). (The signature reads the hub's `surface` and each choice's `kind`.) With --index, signatures already in that file are "seen"; new
// ones are added and listed, so only those need a look in the gallery.
// --view copies one example of each new signature to harness/corpus/view/,
// which the dev gallery shows at #/games/<any id>?hudCorpus.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'

const args = process.argv.slice(2)
const indexAt = args.indexOf('--index')
const indexFile = indexAt >= 0 ? resolve(args.splice(indexAt, 2)[1]) : null
const viewAt = args.indexOf('--view')
const view = viewAt >= 0 && args.splice(viewAt, 1).length > 0
if (args.length === 0) {
  console.error('usage: node harness/corpus/triage.mjs <dir>... [--index <index.json>]')
  process.exit(2)
}

if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map()
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() }
}
const server = await createServer({ root: resolve(import.meta.dirname, '../..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
const { gameDecoder } = await server.ssrLoadModule('/src/arkham/types/Game.ts')
const { interpretGameChoices } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')
const { surfaceDrawsAbilities } = await server.ssrLoadModule('/src/arkham/interpreter/interpretGameChoices.ts')
// The interpreter reads a store for some questions (an agenda's image: helpers' imgsrc); the page
// has Pinia installed, this run needs one active, on the copy the stores load (vite externalises it to dist/pinia.js).
const { createPinia, setActivePinia } = await import(new URL('../../node_modules/pinia/dist/pinia.js', import.meta.url).href)
setActivePinia(createPinia())

/** Wrapper chain down to the leaf question, e.g. "QuestionLabel>ChooseOne". */
function questionShape(q) {
  const tags = []
  for (let node = q; node && typeof node === 'object'; node = node.question) tags.push(node.tag)
  return tags.join('>')
}

function choiceKind(item) {
  const m = item.message
  let leaf = m.ability?.type
  while (leaf?.abilityType) leaf = leaf.abilityType // Objective / DelayedAbility / ForcedWhen wrap another type
  const detail = leaf?.tag ?? m.target?.tag ?? ''
  const sub = item.actionCategory ?? item.triggerKind
  return `${m.tag}${detail ? `:${detail}` : ''}>${item.isFallback ? 'FALLBACK' : `${item.kind}${sub ? `:${sub}` : ''}`}`
}

export function signature(rawQuestion, hub, game) {
  const kinds = [...new Set(hub.allChoices.map(choiceKind))].sort()
  return [questionShape(rawQuestion), hub.surface, game.skillTest ? 'inSkillTest' : '-', kinds.join(',')].join(' | ')
}

const index = indexFile && existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : {}
const seenBefore = new Set(Object.keys(index))
const problems = []
let states = 0

for (const dir of args) {
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const file = join(dir, name)
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    let game
    try {
      game = await gameDecoder.decodePromise(raw)
    } catch (e) {
      problems.push({ file, problem: 'decode', detail: String(e).slice(0, 300) })
      continue
    }
    for (const playerId of Object.keys(raw.question ?? {})) {
      states++
      let hub
      try {
        hub = interpretGameChoices(game, playerId)
      } catch (e) {
        problems.push({ file, playerId, problem: 'interpret', detail: String(e?.stack ?? e).slice(0, 300) })
        continue
      }
      if (hub.conservation.missingIndices.length) problems.push({ file, playerId, problem: 'dropped', detail: hub.conservation.missingIndices })
      const abilityFallbacks = hub.allChoices.filter((c) => c.isFallback && c.message.tag === 'AbilityLabel').map(choiceKind)
      if (abilityFallbacks.length) problems.push({ file, playerId, problem: 'abilityFallback', detail: abilityFallbacks })
      // The skill test modal hides the action dock, so a dock choice under it cannot be clicked (step 40 bug, 730744eca1).
      // An ability on a screen that does not draw it (an action under the skill test screen, say).
      const unowned = hub.allChoices.filter((c) => (c.kind === 'action' || c.kind === 'trigger') && !surfaceDrawsAbilities(hub.surface, c.kind))
      if (unowned.length) problems.push({ file, playerId, problem: 'abilityWithoutScreen', detail: unowned.map(choiceKind) })
      const sig = signature(raw.question[playerId], hub, game)
      const entry = (index[sig] ??= { count: 0, example: { file, playerId } })
      entry.count++
    }
  }
}
await server.close()

const fresh = Object.keys(index).filter((s) => !seenBefore.has(s))
if (indexFile) writeFileSync(indexFile, JSON.stringify(index, null, 1))
if (view) {
  const viewDir = resolve(import.meta.dirname, 'view')
  rmSync(viewDir, { recursive: true, force: true })
  mkdirSync(viewDir)
  const list = fresh.map((sig, i) => {
    copyFileSync(index[sig].example.file, join(viewDir, `${i}.json`))
    return { name: sig, file: `${i}.json`, playerId: index[sig].example.playerId }
  })
  writeFileSync(join(viewDir, 'index.json'), JSON.stringify(list, null, 1))
}
console.log(JSON.stringify({ states, signatures: Object.keys(index).length, new: fresh.length, problems: problems.length }))
for (const s of fresh) console.log(`NEW  ${s}\n     ${index[s].example.file} (${index[s].example.playerId})`)
for (const p of problems) console.log(`PROBLEM ${p.problem} ${p.file}${p.playerId ? ` (${p.playerId})` : ''}: ${JSON.stringify(p.detail)}`)
process.exit(problems.length ? 1 : 0)
