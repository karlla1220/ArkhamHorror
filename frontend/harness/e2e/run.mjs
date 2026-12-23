#!/usr/bin/env node
// Runs scenarios against a running frontend, --jobs at once (half the cores by default):
//   node harness/e2e/run.mjs <scenario> [<scenario> …] --base http://localhost:8301 [--device desktop|phone|fold|both|all, or a comma list] [--jobs <n>] [--keep] [--headed] [--until <n>]
//   node harness/e2e/run.mjs all --base …            (every file in scenarios/: ~5 min for one device on 12 cores)
// Exit 0 when every step of every scenario passed. Each scenario writes its
// report and screenshots to harness/e2e/out/<scenario>-<time>/; a run of more
// than one also writes out/run-<time>.md, one line per scenario.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importFixture } from './fixture.mjs'
import { engine as makeEngine, debug } from './engine.mjs'
import { openTable } from './table.mjs'
import { DEVICES, isPhone, isTouch } from './devices.mjs'
import { wentBack } from './recorder.mjs'
import { SEATS } from './seats.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : args[i + 1]
}
const asked = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
const base = opt('base')
if (asked.length === 0 || !base) {
  console.error('usage: node harness/e2e/run.mjs <scenario…|all> --base <frontend url> [--headed] [--until <n>]')
  process.exit(2)
}
const scenarioNames = asked.includes('all')
  ? readdirSync(resolve(here, 'scenarios')).filter((f) => f.endsWith('.mjs') && !f.startsWith('_')).map((f) => f.replace(/\.mjs$/, '')).sort()
  : asked
const until = Number(opt('until', Infinity))
// desktop (1600×900, mouse) by default; phone is 390×844 with touch; both runs each scenario twice.
const deviceArg = opt('device', 'desktop')
const devices = deviceArg === 'both' ? ['desktop', 'phone'] : deviceArg === 'all' ? Object.keys(DEVICES) : deviceArg.split(',')
if (!devices.every((d) => DEVICES[d])) {
  console.error(`--device must be ${Object.keys(DEVICES).join(', ')}, both, all or a comma list`)
  process.exit(2)
}
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Field-level differences between two views, for the reload check's report.
function viewDiff(a, b, path = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return []
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) {
    return Object.keys({ ...a, ...b }).flatMap((k) => viewDiff(a[k], b[k], `${path}.${k}`))
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const gone = a.filter((x) => !b.some((y) => JSON.stringify(y) === JSON.stringify(x)))
    const added = b.filter((x) => !a.some((y) => JSON.stringify(y) === JSON.stringify(x)))
    return [`${path}: before only ${JSON.stringify(gone)}, after only ${JSON.stringify(added)}`]
  }
  return [`${path}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`]
}

async function runScenario(name, device) {
  // A fresh module per run: a scenario keeps state between its steps (a first layout), and
  // a second device must not start from the first one's.
  const scenario = await import(`./scenarios/${name}.mjs?${device}`)
  // Only the latest run of a scenario on a device is kept (--keep keeps them all): a day of
  // runs on four devices filled the disk with screenshots and traces.
  const outRoot = resolve(here, 'out')
  mkdirSync(outRoot, { recursive: true })
  if (!args.includes('--keep')) {
    for (const d of readdirSync(outRoot, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith(`${name}-${device}-`) && /^\d{4}-/.test(e.name.slice(`${name}-${device}-`.length)))) {
      rmSync(resolve(outRoot, d.name), { recursive: true, force: true })
    }
  }
  const outDir = resolve(outRoot, `${name}-${device}-${stamp()}`)
  mkdirSync(outDir, { recursive: true })

  const started = Date.now()
  const results = []
  const errors = []
  const reloads = []
  const flagged = []
  const shots = []

  const { gameId, tokens } = await importFixture(resolve(here, 'fixtures', scenario.fixture))
  const engine = makeEngine(gameId, tokens)
  await scenario.setup({ engine, debug })
  const g0 = await engine.get()
  const pidOf = Object.fromEntries(Object.values(g0.investigators).map((i) => [i.id, i.playerId]))
  const table = await openTable({
    base, gameId, device, headed: args.includes('--headed'),
    seats: SEATS.map((s) => ({ ...s, token: tokens[s.name] })),
    onError: (seat, message) => errors.push({ seat, message, at: Date.now() }),
  })
  const names = SEATS.map((s) => s.name)
  const codeOf = Object.fromEntries(SEATS.map((s) => [s.name, s.investigator]))
  const seatOf = Object.fromEntries(SEATS.map((s) => [`c${s.investigator}`, s.name]))

  // What a step gets. Moves click in one seat's window; checks read every window.
  const ctx = {
    device,
    // A finger: no hover, a tap. Helpers branch on this; scenarios do not.
    touch: isTouch(device),
    // The phone layout, whose assets and piles are in the portrait's sheet (.hud-phone-toggle).
    phone: isPhone(device),
    // Press a target the way this device does.
    press: (locator) => (isTouch(device) ? locator.tap() : locator.click()),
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
      if (typeof before !== 'number') throw new Error(`the engine's step counter read as ${before}`)
      const page = table.seats[seat].page
      await ctx.press(typeof target === 'string' ? page.locator(target).first() : target(page))
      if (!ctx.touch) await page.mouse.move(2, 898) // off the board, so no hover overlay sits in later screenshots
      await ctx.until(`${seat}'s answer to reach the engine`, async () => (await engine.get()).scenarioSteps > before)
    },
    // The seat's screen once playback is over and two reads 1 s apart agree.
    async settled(seat, timeout = 30000) {
      let prev = null
      return ctx.until(`${seat}'s window to settle`, async () => {
        const v = await table.view(seat)
        if (v.playback) return (prev = null, 'playback running')
        const same = prev !== null && JSON.stringify(prev) === JSON.stringify(v)
        prev = v
        if (!same) await sleep(850)
        return same ? v : 'still changing'
      }, timeout)
    },
    // Reload reproduction: reload one window and check it shows what it showed
    // before (AGENTS.md: same backend state, same screen for that seat). Every
    // field of the view counts, except the focus screens named in `transient`:
    // presentation of an event the backend does not keep as a question (the
    // caller checks the log tail tells it instead). Returns the view after.
    async reloadSame(seat, { transient = [] } = {}) {
      const drop = (v) => ({
        ...v,
        surfaces: v.surfaces.filter((s) => !transient.includes(s.kind)),
        focusButtons: v.focusButtons.filter((b) => !transient.includes(b.split(':')[0])),
      })
      const before = drop(await ctx.settled(seat))
      await table.reload(seat)
      let after
      let diff = []
      try {
        await ctx.until(`${seat} after the reload to match before`, async () => {
          after = drop(await ctx.settled(seat))
          diff = viewDiff(before, after)
          return diff.length === 0 || diff.join('; ')
        }, 20000)
      } finally {
        const step = results.length + 1
        reloads.push({ step, seat, ok: diff.length === 0, diff, surfaces: [...before.surfaces.map((s) => s.kind), ...transient.map((k) => `${k} (transient)`)].join('+') || 'none' })
        writeFileSync(resolve(outDir, `reload-${String(step).padStart(2, '0')}-${seat}.json`), JSON.stringify({ before, after }, null, 1))
      }
      return after
    },
    // A product bug the scenario found: noted in the report and failing the
    // scenario, but the steps go on (a known bug must not hide later ones).
    flag(message) {
      flagged.push({ step: results.length + 1, message })
      console.log(`     PRODUCT BUG: ${message}`)
    },
    // Console errors that are a flagged product bug: taken out of the step's error
    // check and flagged instead, so the step's own checks still decide it.
    flagErrors(pattern, message) {
      const hit = errors.filter((e) => pattern.test(e.message))
      if (!hit.length) return
      errors.splice(0, errors.length, ...errors.filter((e) => !pattern.test(e.message)))
      this.flag(`${message} (${[...new Set(hit.map((e) => e.seat))].join(', ')}: ${hit[0].message})`)
    },
    // The recorder's samples of a window since `t`: for screens too brief to poll.
    trace: (seat, since) => table.trace(seat, since),
    // What the seat can click now (the harness hook `--can-interact`), for writing steps.
    interactive: (seat) =>
      table.seats[seat].page.evaluate(() =>
        [...document.querySelectorAll('[class*="can-interact"]')].map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${[...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`).join(' ')} "${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)}"`),
      ),
    outDir,
    /* A fresh window for one seat, for a moment worth watching: `video` records it (the
     * table's own windows don't: hours of video nobody watches), `scale` shoots it at that
     * pixel density (a small card's frames). `stop` closes it and, for a video, saves
     * <name>.webm in the out dir; `ms()` is the time into the video. */
    async window(seat, { video = false, scale } = {}) {
      const s = table.seats[seat]
      const vctx = await s.ctx.browser().newContext({
        ...DEVICES[device], locale: 'ko-KR', ...(scale ? { deviceScaleFactor: scale } : {}),
        ...(video ? { recordVideo: { dir: resolve(outDir, 'video'), size: DEVICES[device].viewport } } : {}),
      })
      await vctx.addCookies([{ name: 'arkham-token', value: s.token, url: base }])
      await vctx.addInitScript(() => localStorage.setItem('language', 'ko'))
      const page = await vctx.newPage()
      const t0 = Date.now()
      await page.goto(`${base}/#/games/${gameId}`)
      await page.waitForSelector('.game-main', { timeout: 60000 })
      return {
        page,
        ms: () => Date.now() - t0,
        async stop(name) {
          await vctx.close()
          if (!video) return null
          const path = resolve(outDir, `${name}.webm`)
          await page.video().saveAs(path)
          return path
        },
      }
    },
    // Every window, or only the ones named (a moment too brief to shoot them all).
    async shot(label, only = names) {
      const paths = []
      for (const n of only) {
        const path = resolve(outDir, `${String(results.length + 1).padStart(2, '0')}-${label}-${n}.png`)
        // What the window shows, for the UI catalog (catalog.mjs groups shots by it).
        const screen = await table.read(n).catch(() => null)
        const modals = await table.modals(n).catch(() => [])
        await table.seats[n].page.screenshot({ path })
        paths.push(path)
        shots.push({ file: path.split('/').pop(), step: results.length + 1, stepName: scenario.steps[results.length]?.name ?? '', label, seat: n, surfaces: screen?.surfaces ?? [], modals, pills: screen?.pills ?? 0, playback: screen?.playback ?? false })
      }
      return paths
    },
  }

  // After every step, in every window: at most one focus screen, no errors, nothing a
  // finger can't reach (table.mjs readLayout). Layout warnings go to the report only.
  const layoutWarnings = new Map()
  async function invariants(step) {
    const all = await ctx.readAll()
    const bad = names.filter((n) => all[n].surfaces.length > 1).map((n) => `${n} shows ${all[n].surfaces.map((s) => s.kind).join(' + ')}`)
    const layout = []
    for (const n of names) {
      let { fail, warn } = await table.layout(n)
      // Read again after an animation's length: a card still sliding into place covers another for a moment.
      if (fail.length) ({ fail, warn } = (await sleep(800), await table.layout(n)))
      layout.push(...fail.map((f) => `${n}: ${f}`))
      for (const w of warn) if (!layoutWarnings.has(w)) layoutWarnings.set(w, `step ${step}, ${n}`)
    }
    const errs = errors.splice(0).map((e) => `${e.seat}: ${e.message.slice(0, 300)}`)
    return [...bad, ...layout, ...errs]
  }

  // PERF_TRACE=<file>: a Chrome timeline trace of the first seat's window over the whole run (open in DevTools' Performance panel).
  if (process.env.PERF_TRACE) await table.browser.startTracing(table.seats[names[0]].page, { path: process.env.PERF_TRACE, categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing', ...(process.env.PERF_INVALIDATION ? ['disabled-by-default-devtools.timeline.invalidationTracking'] : [])] })
  let failed = false
  for (const [i, step] of scenario.steps.entries()) {
    if (i >= until) break
    const t0 = Date.now()
    const r = { n: i + 1, name: step.name, ok: true, ms: 0, notes: [], shots: [] }
    try {
      const note = await step.run(ctx)
      // a step may end on a helper's return value (c.decides gives every window's view): only text is a note
      for (const n of [note].flat()) if (typeof n === 'string' && n) r.notes.push(n)
      const problems = await invariants(i + 1)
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
    if (process.env.VUE_PERF) {
      const perf = {}
      for (const n of names) perf[n] = await table.seats[n].page.evaluate(() => window.__vuePerf?.take()).catch(() => null)
      writeFileSync(resolve(outDir, `perf-${String(r.n).padStart(2, '0')}.json`), JSON.stringify({ step: r.name, ms: r.ms, perf }))
    }
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${String(r.n).padStart(2)} ${r.name} (${(r.ms / 1000).toFixed(1)}s)${r.ok ? '' : `\n     ${r.notes.join('\n     ')}`}`)
    if (!r.ok) break // later steps stand on this one's state
  }

  // The recorder: a screen state that comes back after a newer one replaced it
  // means the window showed an older state again (the reviewers' 0.2 s logger).
  if (process.env.PERF_TRACE) await table.browser.stopTracing()
  const found = []
  for (const n of names) {
    const segments = await table.segments(n)
    writeFileSync(resolve(outDir, `trace-${n}.json`), JSON.stringify(segments, null, 1))
    for (const w of segments.flatMap((t) => wentBack(t))) found.push(`${n} at +${((w.at - started) / 1000).toFixed(1)}s: ${w.shown} → back to ${w.backTo}`)
  }
  if (found.length || flagged.length) failed = true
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
    ...results.map((r) => `| ${r.n} | ${r.name} | ${r.ok ? 'pass' : '**FAIL**'} | ${(r.ms / 1000).toFixed(1)}s | ${r.notes.join('<br>').replace(/\|/g, '\\|').replace(/\n/g, '<br>')} | ${r.shots.map((p) => `[${p.split('/').pop()}](${p})`).join(' ')} |`),
    '',
    `## Recorder: screen went back to an older state — ${found.length ? `**${found.length} FAIL**` : 'none'}`,
    ...found.map((w) => `- ${w}`),
    '',
    `## Product bugs flagged — ${flagged.length ? `**${flagged.length}**` : 'none'}`,
    ...flagged.map((f) => `- step ${f.step}: ${f.message.replace(/\|/g, '\\|')}`),
    '',
    `## Reload reproduction — ${reloads.length} checks, ${reloads.filter((r) => !r.ok).length} differ`,
    ...reloads.map((r) => `- step ${r.step}, ${r.seat} (${r.surfaces}): ${r.ok ? 'same' : `**differs**: ${r.diff.join('; ').replace(/\|/g, '\\|')}`}`),
    '',
    `## Layout warnings (${device}) — ${layoutWarnings.size || 'none'}`,
    ...[...layoutWarnings].map(([w, at]) => `- ${at}: ${w.replace(/\|/g, '\\|')}`),
  ]
  writeFileSync(resolve(outDir, 'report.md'), lines.join('\n') + '\n')
  writeFileSync(resolve(outDir, 'shots.json'), JSON.stringify(shots, null, 1))
  console.log(`\n${name} [${device}]: ${failed ? 'FAIL' : 'PASS'} in ${total}s — ${resolve(outDir, 'report.md')}`)
  return {
    name, device, failed, total, report: resolve(outDir, 'report.md'),
    steps: `${results.filter((r) => r.ok).length}/${scenario.steps.length}`,
    failedStep: results.find((r) => !r.ok)?.name ?? (found.length ? 'recorder' : flagged.length ? `product bug flagged at step ${flagged.map((f) => f.step).join(', ')}` : ''),
    reloads: `${reloads.filter((r) => r.ok).length}/${reloads.length}`,
  }
}

// --jobs n: run n scenario × device pairs at once. Each has its own game and browser, so they
// share nothing but the engine; the log lines of runs at once interleave, the summary does not.
// By default half the cores: three windows a job keep about 1.5 cores busy.
const jobs = Math.max(1, Number(opt('jobs', Math.floor(cpus().length / 2))) || 1)
// Longest first (by step count), so the last job to finish is a short one.
const stepCount = Object.fromEntries(await Promise.all(scenarioNames.map(async (n) => [n, (await import(`./scenarios/${n}.mjs`)).steps.length])))
const queue = devices.flatMap((device) => scenarioNames.map((name) => ({ name, device })))
  .sort((a, b) => stepCount[b.name] - stepCount[a.name])
const runs = []
async function worker() {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { name, device } = next
    try {
      runs.push(await runScenario(name, device))
    } catch (e) {
      // Setup or opening the windows failed: no step ran.
      console.log(`\n${name} [${device}]: FAIL before the first step — ${e.message.split('\n')[0]}`)
      runs.push({ name, device, failed: true, total: '-', report: '', steps: '0', failedStep: `setup: ${e.message.split('\n')[0]}`, reloads: '-' })
    }
  }
}
await Promise.all(Array.from({ length: jobs }, worker))
runs.sort((a, b) => devices.indexOf(a.device) - devices.indexOf(b.device) || a.name.localeCompare(b.name))
if (runs.length > 1) {
  const file = resolve(here, 'out', `run-${stamp()}.md`)
  writeFileSync(file, [
    `# e2e run — ${runs.filter((r) => !r.failed).length}/${runs.length} scenarios passed`,
    '',
    `- base: ${base}`,
    '',
    '| scenario | device | result | steps passed | reload checks same | time | failed at | report |',
    '|---|---|---|---|---|---|---|---|',
    ...runs.map((r) => `| ${r.name} | ${r.device} | ${r.failed ? '**FAIL**' : 'pass'} | ${r.steps} | ${r.reloads} | ${r.total}s | ${r.failedStep.replace(/\|/g, '\\|')} | ${r.report ? `[report](${r.report})` : ''} |`),
  ].join('\n') + '\n')
  console.log(`\n${runs.filter((r) => !r.failed).length}/${runs.length} scenarios passed — ${file}`)
}
process.exit(runs.some((r) => r.failed) ? 1 : 0)
