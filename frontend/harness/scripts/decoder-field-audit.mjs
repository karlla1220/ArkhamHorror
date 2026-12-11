// Find game JSON keys the frontend decoders drop (and declared keys never sent).
//
//   node harness/scripts/decoder-field-audit.mjs <dir>... [--json out.json]
//
// Input: PublicGame JSON files, one per state (corpus walks, arkham-replay
// --dump-dir, the spec-suite hook). Every `JsonDecoder.object` in src/ is swapped
// for one that records, on success, the keys it read off each JSON object. After
// a game decodes, keys present on an object that no successful object decoder
// read are "unread"; declared keys never present on any object are "never sent".
// Situations (dir name without -sN, phase +skillTest) are where the value was non-empty.
//
// shortcut: inside a oneOf, an alternative whose inner object decoded but whose
// outer shape failed still counts as having read its keys; fine for a survey.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { createServer } from 'vite'

const args = process.argv.slice(2)
const jsonAt = args.indexOf('--json')
const jsonOut = jsonAt >= 0 ? resolve(args.splice(jsonAt, 2)[1]) : null
if (args.length === 0) {
  console.error('usage: node harness/scripts/decoder-field-audit.mjs <dir>... [--json out.json]')
  process.exit(2)
}

if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map()
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() }
}

// Objects touched during the current game decode: json -> { names, read }
let touched = new Map()
globalThis.__decoderAudit = (T, inner, decoders, name) => {
  const declared = Object.entries(decoders).map(([k, d]) => (d instanceof T.Decoder ? k : d.fromKey))
  // same name, different key sets (e.g. two 'Ability' decoders) get told apart
  const id = `${name}\u0000${declared.join(',')}`
  declaredByName.set(id, declared)
  idsByName.set(name, (idsByName.get(name) ?? new Set()).add(id))
  return new T.Decoder((json) => {
    const r = inner.decode(json)
    if (r.isOk() && json !== null && typeof json === 'object' && !Array.isArray(json)) {
      const t = touched.get(json) ?? { names: new Set(), read: new Set() }
      t.names.add(id)
      for (const k of declared) t.read.add(k)
      touched.set(json, t)
    }
    return r
  })
}
const declaredByName = new Map() // id -> declared JSON keys
const idsByName = new Map()
const display = (id) => {
  const [name, keys] = id.split('\u0000')
  if (idsByName.get(name).size === 1) return name
  const ks = keys.split(',')
  return `${name}{${ks.slice(0, 3).join(',')}${ks.length > 3 ? ',...' : ''}}`
}

const SHIM = '\0decoder-audit-shim.js' // not *.json, or vite:json claims it
const server = await createServer({
  root: resolve(import.meta.dirname, '../..'),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
  ssr: { noExternal: ['ts.data.json'] }, // else src/ imports skip resolveId and load the real module
  plugins: [{
    name: 'decoder-audit',
    enforce: 'pre',
    resolveId: (id, importer) => (id === 'ts.data.json' && importer !== SHIM ? SHIM : null),
    load: (id) => id !== SHIM ? null : `
      import * as T from 'ts.data.json'
      export * from 'ts.data.json'
      export function object(decoders, name) { return globalThis.__decoderAudit(T, T.object(decoders, name), decoders, name) }`,
  }],
})

// Self-check: the shim is what src/ sees, and it catches an extra key.
const JD = await server.ssrLoadModule('ts.data.json')
JD.object({ a: JD.string() }, 'SelfCheck').decode({ a: 'x', extra: 1 })
assert.deepEqual([...[...touched.values()][0].read], ['a'], 'decoder shim not active')
touched = new Map()
declaredByName.clear()
idsByName.clear()

const { gameDecoder } = await server.ssrLoadModule('/src/arkham/types/Game.ts')

// stats per decoder label: objects seen, declared-key presence, unread keys
const stats = new Map()
const statFor = (label) => {
  if (!stats.has(label)) stats.set(label, { objects: 0, present: new Map(), unread: new Map() })
  return stats.get(label)
}
const isEmpty = (v) => v == null || v === false || v === 0 || v === '' || (typeof v === 'object' && Object.keys(v).length === 0)
const short = (v) => { const s = JSON.stringify(v) ?? 'undefined'; return s.length > 70 ? `${s.slice(0, 67)}...` : s }

let games = 0
const failures = []
for (const dir of args) {
  const where = basename(resolve(dir)).replace(/-s\d+$/, '')
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const file = join(dir, name)
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    touched = new Map()
    const r = gameDecoder.decode(raw)
    if (!r.isOk()) { failures.push(`${file}: ${String(r.error).slice(0, 200)}`); continue }
    games++
    const phase = `${raw.phase}${raw.skillTest ? '+skillTest' : ''}`
    for (const [json, { names, read }] of touched) {
      const label = [...names].sort().join('+')  // ids; shown via display()
      const s = statFor(label)
      s.objects++
      for (const k of Object.keys(json)) {
        if (read.has(k)) { s.present.set(k, (s.present.get(k) ?? 0) + 1); continue }
        const u = s.unread.get(k) ?? { count: 0, nonEmpty: 0, scenarios: new Set(), phases: new Set(), example: short(json[k]), file }
        u.count++
        // entity records send every key (null/[]/false when unused), so situations count non-empty values only
        if (!isEmpty(json[k])) {
          if (u.nonEmpty++ === 0) Object.assign(u, { example: short(json[k]), file })
          u.scenarios.add(where)
          u.phases.add(phase)
        }
        s.unread.set(k, u)
      }
    }
  }
}
await server.close()

// "never sent": declared on a decoder name, absent from every object that name decoded
const presentByName = new Map()
for (const [label, s] of stats) {
  for (const n of label.split('+')) { // ids contain no '+'
    const p = presentByName.get(n) ?? new Set()
    for (const k of s.present.keys()) p.add(k)
    presentByName.set(n, p)
  }
}

const unreadRows = [...stats].flatMap(([label, s]) => [...s.unread].map(([key, u]) => ({ decoder: label.split('+').map(display).join(' + '), key, count: u.count, nonEmpty: u.nonEmpty, objects: s.objects, scenarios: [...u.scenarios].sort(), phases: [...u.phases].sort(), example: u.example, file: u.file })))
  .sort((a, b) => a.decoder.localeCompare(b.decoder) || b.count - a.count)
const neverSent = [...presentByName].map(([n, p]) => ({ decoder: display(n), keys: (declaredByName.get(n) ?? []).filter((k) => !p.has(k)) })).filter((r) => r.keys.length > 0)

const cell = (xs) => (xs.length > 4 ? `${xs.slice(0, 4).join(', ')} (+${xs.length - 4})` : xs.join(', '))
console.log(`# Decoder field audit: ${games} game states, ${failures.length} decode failures\n`)
console.log('## Sent but not read\n\n| decoder | key | with key / decoded | non-empty | scenarios (non-empty) | phases (non-empty) | example (non-empty if any) |\n|---|---|---|---|---|---|---|')
for (const r of unreadRows) console.log(`| ${r.decoder} | \`${r.key}\` | ${r.count}/${r.objects} | ${r.nonEmpty} | ${cell(r.scenarios)} | ${cell(r.phases)} | \`${r.example.replaceAll('|', '\\|')}\` |`)
console.log('\n## Declared but never sent in this corpus\n\n| decoder | keys |\n|---|---|')
for (const r of neverSent) console.log(`| ${r.decoder} | ${r.keys.map((k) => `\`${k}\``).join(' ')} |`)
for (const f of failures.slice(0, 10)) console.error(`decode failure: ${f}`)
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ games, failures, unread: unreadRows, neverSent }, null, 2))
