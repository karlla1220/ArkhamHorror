#!/usr/bin/env node
// Runs one scenario against a running frontend:
//   node harness/e2e/run.mjs <scenario> --base http://localhost:8301 [--headed] [--until <n>]
// Exit 0 when every step passed. Report and screenshots go to harness/e2e/out/.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importFixture } from './fixture.mjs'
import { engine as makeEngine, debug } from './engine.mjs'
import { openTable } from './table.mjs'
import { wentBack } from './recorder.mjs'
import { SEATS } from './seats.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : args[i + 1]
}
const name = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
const base = opt('base')
if (!name || !base) {
  console.error('usage: node harness/e2e/run.mjs <scenario> --base <frontend url> [--headed] [--until <n>]')
  process.exit(2)
}
const until = Number(opt('until', Infinity))
const scenario = await import(`./scenarios/${name}.mjs`)
const outDir = resolve(here, 'out', `${name}-${new Date().toISOString().replace(/[:.]/g, '-')}`)
mkdirSync(outDir, { recursive: true })

const started = Date.now()
const results = []
const errors = []
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const { gameId, tokens } = await importFixture(resolve(here, 'fixtures', scenario.fixture))
const engine = makeEngine(gameId, tokens)
await scenario.setup({ engine, debug })
const g0 = await engine.get()
const pidOf = Object.fromEntries(Object.values(g0.investigators).map((i) => [i.id, i.playerId]))
const table = await openTable({
  base, gameId, headed: args.includes('--headed'),
  seats: SEATS.map((s) => ({ ...s, token: tokens[s.name] })),
  onError: (seat, message) => errors.push({ seat, message, at: Date.now() }),
})
const names = SEATS.map((s) => s.name)
const codeOf = Object.fromEntries(SEATS.map((s) => [s.name, s.investigator]))
const seatOf = Object.fromEntries(SEATS.map((s) => [`c${s.investigator}`, s.name]))

// What a step gets. Moves click in one seat's window; checks read every window.
const ctx = {
  engine, gameId, names, sleep,
  page: (seat) => table.seats[seat].page,
  read: (seat) => table.read(seat),
  readAll: async () => Object.fromEntries(await Promise.all(names.map(async (n) => [n, await table.read(n)]))),
  pid: (seat) => pidOf[`c${codeOf[seat]}`],
  code: (seat) => codeOf[seat],
  // Poll until `fn` returns a truthy non-string; a string says why not yet, and
  // is what the failure reports.
  async until(what, fn, timeout = 15000) {
    const end = Date.now() + timeout
    let last
    while (Date.now() < end) {
      try {
        last = await fn()
        if (last && typeof last !== 'string') return last
      } catch (e) {
        last = e.message
      }
      await sleep(150)
    }
    throw new Error(`timed out waiting for ${what}; last: ${typeof last === 'string' ? last : JSON.stringify(last)}`)
  },
  // The engine waits on exactly this seat, and every window names it: the turn
  // indicator's portrait and the tab running light.
  async decides(seat, timeout) {
    await ctx.until(`engine to wait on ${seat}`, async () => {
      const d = await engine.deciders()
      return d.length === 1 && seatOf[d[0]] === seat ? true : `engine waits on ${d.join(',') || 'nobody'}`
    }, timeout)
    return ctx.until(`every window to name ${seat}`, async () => {
      const all = await ctx.readAll()
      const wrong = names.filter((n) => all[n].turn?.code !== codeOf[seat] || all[n].busyTabs.join() !== ctx.pid(seat))
      return wrong.length === 0 ? all : `${wrong.map((n) => `${n}: turn ${all[n].turn?.code} busy ${all[n].busyTabs}`).join('; ')}`
    }, timeout)
  },
  // A move: click in one seat's window and wait until the engine took the answer.
  async answer(seat, target) {
    const before = (await engine.get()).scenarioSteps
    const page = table.seats[seat].page
    await (typeof target === 'string' ? page.locator(target).first() : target(page)).click()
    await page.mouse.move(2, 898) // off the board, so no hover overlay sits in later screenshots
    await ctx.until(`${seat}'s answer to reach the engine`, async () => (await engine.get()).scenarioSteps > before)
  },
  // The recorder's samples of a window since `t`: for screens too brief to poll.
  trace: (seat, since) => table.trace(seat, since),
  // What the seat can click now (the harness hook `--can-interact`), for writing steps.
  interactive: (seat) =>
    table.seats[seat].page.evaluate(() =>
      [...document.querySelectorAll('[class*="can-interact"]')].map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${[...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`).join(' ')} "${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)}"`),
    ),
  async shot(label) {
    const paths = []
    for (const n of names) {
      const path = resolve(outDir, `${String(results.length + 1).padStart(2, '0')}-${label}-${n}.png`)
      await table.seats[n].page.screenshot({ path })
      paths.push(path)
    }
    return paths
  },
}

// After every step, in every window: at most one focus screen, no errors.
async function invariants() {
  const all = await ctx.readAll()
  const bad = names.filter((n) => all[n].surfaces.length > 1).map((n) => `${n} shows ${all[n].surfaces.map((s) => s.kind).join(' + ')}`)
  const errs = errors.splice(0).map((e) => `${e.seat}: ${e.message.slice(0, 300)}`)
  return [...bad, ...errs]
}

let failed = false
for (const [i, step] of scenario.steps.entries()) {
  if (i >= until) break
  const t0 = Date.now()
  const r = { n: i + 1, name: step.name, ok: true, ms: 0, notes: [], shots: [] }
  try {
    const note = await step.run(ctx)
    if (note) r.notes.push(note)
    const problems = await invariants()
    if (problems.length) throw new Error(problems.join('\n'))
    if (step.shot) r.shots = await ctx.shot(step.shot)
  } catch (e) {
    r.ok = false
    failed = true
    r.notes.push(e.message)
    r.shots = await ctx.shot('FAIL').catch(() => [])
  }
  r.ms = Date.now() - t0
  results.push(r)
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${String(r.n).padStart(2)} ${r.name} (${(r.ms / 1000).toFixed(1)}s)${r.ok ? '' : `\n     ${r.notes.join('\n     ')}`}`)
  if (!r.ok) break // later steps stand on this one's state
}

// The recorder: a screen state that comes back after a newer one replaced it
// means the window showed an older state again (the reviewers' 0.2 s logger).
const found = []
for (const n of names) {
  const trace = await table.trace(n)
  writeFileSync(resolve(outDir, `trace-${n}.json`), JSON.stringify(trace, null, 1))
  for (const w of wentBack(trace)) found.push(`${n} at +${((w.at - started) / 1000).toFixed(1)}s: ${w.shown} → back to ${w.backTo}`)
}
if (found.length) failed = true
await table.close()

const total = ((Date.now() - started) / 1000).toFixed(1)
const lines = [
  `# ${name} — ${failed ? 'FAIL' : 'PASS'}`,
  '',
  `- base: ${base}`,
  `- game: ${gameId}`,
  `- time: ${total}s`,
  '',
  '| # | step | result | time | notes | screenshots |',
  '|---|---|---|---|---|---|',
  ...results.map((r) => `| ${r.n} | ${r.name} | ${r.ok ? 'pass' : '**FAIL**'} | ${(r.ms / 1000).toFixed(1)}s | ${r.notes.join('<br>').replace(/\|/g, '\\|')} | ${r.shots.map((p) => `[${p.split('/').pop()}](${p})`).join(' ')} |`),
  '',
  `## Recorder: screen went back to an older state — ${found.length ? `**${found.length} FAIL**` : 'none'}`,
  ...found.map((w) => `- ${w}`),
]
writeFileSync(resolve(outDir, 'report.md'), lines.join('\n') + '\n')
console.log(`\n${failed ? 'FAIL' : 'PASS'} in ${total}s — ${resolve(outDir, 'report.md')}`)
process.exit(failed ? 1 : 0)
