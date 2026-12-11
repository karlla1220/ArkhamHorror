// Check POST /arkham/games/:id/preview against the real engine for fight
// abilities that do not name their enemy (weapon/spell AbilityLabels).
//
//   node harness/scripts/fight-preview-check.mjs <outDir> [--windows N] [--groups a,b]
//
// Per group: a fresh game (scenario + seats), weapons put into play and enemies
// placed through debug messages, then up to N action windows. At each window,
// every fight ability i is previewed ([[i]]) and then answered for real; the
// preview's question/skillTest must deep-equal the engine's next question for
// the caller. When that question is not the enemy pick (ammo count, Cookie's
// mode, a reaction, another seat), every follow-up j is previewed ([[i, j]])
// and answered for real too. Every real answer is undone, so all branches start
// from the same state. Between windows a random fight (or end turn) moves the
// game on. Results: <outDir>/results.jsonl, summary on stdout.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { api } from '../lib/api.mjs'
import { ensureLogin } from '../flows/login.mjs'
import * as L from './fight-preview-lib.mjs'

// Hand x2 weapons share a group only with arcane/accessory/slotless ones, or the second weapon gets discarded.
const GROUPS = {
  knife45: { scenario: '01104', weapons: ['c01086', 'c01016'], enemies: ['c01160', 'c01159'] },
  flamer: { scenario: '01120', weapons: ['c04305', 'c01060'], enemies: ['c01160', 'c01161', 'c01159'] },
  bar: { scenario: '02041', weapons: ['c04229', 'c02154'], enemies: ['c01160', 'c01159'] },
  cookie: { scenario: '03043', weapons: ['c08732', 'c01020'], enemies: ['c01160', 'c02090'] },
  runic: { scenario: '05043', weapons: ['c09022', 'c06280'], enemies: ['c01159', 'c01160'] },
  shotgun: { scenario: '01104', weapons: ['c01029', 'c05273'], enemies: ['c01161', 'c02090'] },
  lightning: { scenario: '06039', weapons: ['c02301', 'c01060'], enemies: ['c01160', 'c01159'] },
  typewriter: { scenario: '01142', weapons: ['c02304', 'c05273'], enemies: ['c01160', 'c01161'] },
  blades: { scenario: '02041', weapons: ['c07029', 'c05118'], enemies: ['c01160', 'c01159'] },
  axes: { scenario: '07041', weapons: ['c02032', 'c05114'], enemies: ['c01159', 'c01160'] },
  sledge: { scenario: '04043', weapons: ['c08094', 'c04017'], enemies: ['c01160', 'c01161'] },
  colts: { scenario: '05043', weapons: ['c03020', 'c07025'], enemies: ['c01160', 'c02090'] },
  twoSeats: { scenario: '01104', players: 2, weapons: ['c01086', 'c01016'], enemies: ['c01160', 'c01159'] },
}

const args = process.argv.slice(2)
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : dflt }
const windows = Number(opt('--windows', 5))
const groups = opt('--groups', Object.keys(GROUPS).join(',')).split(',')
const [outDir] = args
if (!outDir) { console.error('usage: node harness/scripts/fight-preview-check.mjs <outDir> [--windows N] [--groups a,b]'); process.exit(2) }
mkdirSync(outDir, { recursive: true })
const out = join(outDir, 'results.jsonl')
const log = (row) => appendFileSync(out, JSON.stringify(row) + '\n')

const pick = (xs) => xs[Math.floor(Math.random() * xs.length)]
const doneish = (c) => /Button$/.test(c.tag) && c.tag !== 'EndTurnButton' || /done|continue|skip|keep|start|noMore/i.test(c.label ?? '')
const describe = (q) => {
  if (!q) return 'none'
  const tags = []
  for (let n = q; n; n = n.question) tags.push(n.tag)
  return `${tags.join('>')}[${[...new Set(L.choicesOf(q).map((c) => c.tag))].join(',')}]`
}
const timed = async (f) => { const t = performance.now(); const v = await f(); return [v, Math.round(performance.now() - t)] }

/** Answer whatever is asked until `me` has an action window; null if the game ends first. */
async function toWindow(gameId, ctx, budget = 150) {
  let last
  for (let i = 0; i < budget; i++) {
    const g = await L.fetch(gameId)
    if (g.gameState?.tag === 'IsOver') { log({ kind: 'stop', ...ctx, why: 'game over' }); return null }
    const asks = Object.entries(g.question ?? {})
    const win = asks.find(([, q]) => L.isActionWindow(q))
    if (win) return { g, me: win[0], q: win[1] }
    if (asks.length === 0) { log({ kind: 'stop', ...ctx, why: 'no question' }); return null }
    last = describe(asks[0][1])
    const [pid, q] = asks[0]
    const cs = L.choicesOf(q)
    const amounts = L.followUps(q).filter((f) => /Amounts/.test(f.label))
    const body = amounts.length > 0 ? amounts[0].body(pid) : L.answerBody(Math.max(0, cs.findIndex(doneish)), pid)
    await api.update(gameId, body).catch(() => api.update(gameId, L.answerBody(0, pid))).catch(() => {})
  }
  log({ kind: 'stop', ...ctx, why: `no window within ${budget} answers`, last })
  return null
}

/** The caller's view after a real answer, matching what a preview returns. */
const realView = (g, me) => ({ question: g.question?.[me] ?? null, skillTest: g.skillTest ?? null })

let diffN = 0
/** Keep both sides of anything that is not an exact match, for a look by hand. */
function keepDiff(verdict, p, real, meta) {
  if (verdict === 'match' || verdict === 'match-not-yours' || verdict === 'match-except-new-ids' || !real) return
  writeFileSync(join(outDir, `diff-${++diffN}.json`), JSON.stringify({ meta, preview: p, real }, null, 1))
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
let knownIds = new Set() // ids in the window's game; anything else was minted by the answer
/** Rename ids minted after the window (a new skill test id, ...) in order of appearance. */
function normalizeIds(v) {
  const fresh = new Map()
  return JSON.parse(JSON.stringify(v ?? null).replace(UUID, (id) => knownIds.has(id) ? id : (fresh.has(id) ? fresh.get(id) : (fresh.set(id, `new#${fresh.size}`), fresh.get(id)))))
}

function compare(p, real) {
  if (p.status !== 'ok') {
    if (p.reason === 'the next question is not yours' && real.question === null) return 'match-not-yours'
    return `preview-${p.status}`
  }
  if (isDeepStrictEqual(p.question ?? null, real.question)) {
    return isDeepStrictEqual(p.skillTest ?? null, real.skillTest) ? 'match' : 'match-question-skillTest-differs'
  }
  if (isDeepStrictEqual(normalizeIds({ q: p.question, s: p.skillTest }), normalizeIds({ q: real.question, s: real.skillTest }))) return 'match-except-new-ids'
  return isDeepStrictEqual(L.enemiesOf(p.question), L.enemiesOf(real.question)) && L.enemiesOf(real.question).length > 0
    ? 'enemies-match-question-differs' : 'mismatch'
}

async function undoTo(gameId, step) {
  for (let i = 0; i < 4; i++) {
    const g = await L.fetch(gameId)
    if (g.scenarioSteps === step) return true
    if (g.scenarioSteps < step) return false
    await L.undo(gameId).catch(() => {})
  }
  return (await L.fetch(gameId)).scenarioSteps === step
}

async function checkWindow(ctx, gameId, { g, me, q }) {
  const step = g.scenarioSteps
  knownIds = new Set(JSON.stringify(g).match(UUID) ?? [])
  const fights = L.choicesOf(q).map((c, i) => [i, c]).filter(([, c]) => L.isFightAbility(c))
  if (fights.length === 0) return 0
  const label = (c) => `${g.assets[c.ability.source?.contents]?.cardCode ?? c.ability.source?.tag}#${c.ability.index}`
  // one batched call, for the batch timing
  const [batch, batchMs] = await timed(() => L.preview(gameId, fights.map(([i]) => [L.answerBody(i, me, step)])))
  log({ kind: 'batch', ...ctx, step, runs: fights.length, ms: batchMs })
  for (const [k, [i, c]] of fights.entries()) {
    const [single, ms] = await timed(() => L.preview(gameId, [[L.answerBody(i, me, step)]]))
    const p = single.results[0]
    // Later runs are previewed after the earlier ones were answered and undone, so compare modulo minted ids too.
    const batchSame = isDeepStrictEqual(batch.results[k], p) ? true : isDeepStrictEqual(normalizeIds(batch.results[k]), normalizeIds(p)) ? 'except-new-ids' : false
    // Not the enemy pick yet: preview each follow-up j from the window, before answering anything.
    const follow = p.status === 'ok' && L.enemiesOf(p.question).length === 0 ? L.followUps(p.question).slice(0, 16) : []
    const [deep, deepMs] = follow.length > 0
      ? await timed(() => L.preview(gameId, follow.map((f) => [L.answerBody(i, me, step), f.body(me)])))
      : [null, 0]
    let real, realErr, otherSeats = null
    try {
      await api.update(gameId, L.answerBody(i, me, step))
      const g1 = await L.fetch(gameId)
      real = realView(g1, me)
      otherSeats = Object.keys(g1.question ?? {}).filter((s) => s !== me).map((s) => describe(g1.question[s]))
    } catch (e) { realErr = e.message.slice(0, 200) }
    const row = { kind: 'run', ...ctx, step, ability: label(c), choice: i, ms, batchSame, status: p.status, reason: p.reason,
      verdict: realErr ? 'real-answer-failed' : compare(p, real), realErr,
      previewNext: describe(p.question), realNext: real ? describe(real.question) : null,
      previewEnemies: L.enemiesOf(p.question), realEnemies: real ? L.enemiesOf(real.question) : null, otherSeats }
    log(row)
    keepDiff(row.verdict, p, real, { ...ctx, ability: row.ability })
    if (deep && real) {
      const afterStep = (await L.fetch(gameId)).scenarioSteps
      for (const [n, f] of follow.entries()) {
        const dp = deep.results[n]
        let r2, err2
        try {
          await api.update(gameId, f.body(me, afterStep))
          r2 = realView(await L.fetch(gameId), me)
        } catch (e) { err2 = e.message.slice(0, 200) }
        log({ kind: 'run2', ...ctx, step, ability: label(c), choice: i, follow: n, followLabel: f.label,
          batchMs: deepMs, runs: follow.length, status: dp.status, reason: dp.reason, verdict: err2 ? 'real-answer-failed' : compare(dp, r2), realErr: err2,
          previewNext: describe(dp.question), realNext: r2 ? describe(r2.question) : null,
          previewEnemies: L.enemiesOf(dp.question), realEnemies: r2 ? L.enemiesOf(r2.question) : null })
        keepDiff(err2 ? 'x' : compare(dp, r2), dp, r2, { ...ctx, ability: label(c), follow: f.label })
        if (!(await undoTo(gameId, afterStep))) { log({ kind: 'undo-failed', ...ctx, at: afterStep }); return -1 }
      }
    }
    if (!(await undoTo(gameId, step))) { log({ kind: 'undo-failed', ...ctx, at: step }); return -1 }
    const back = await L.fetch(gameId)
    if (!isDeepStrictEqual(back.question?.[me], q)) log({ kind: 'undo-differs', ...ctx, at: step })
  }
  return fights.length
}

/** Move on: a random fight to its end, or end the turn when no action is left. */
async function moveOn(gameId, { g, me, q }) {
  const cs = L.choicesOf(q)
  const fights = cs.map((c, i) => [i, c]).filter(([, c]) => L.isFightAbility(c))
  const inv = g.investigators[g.activeInvestigatorId]
  const idx = fights.length > 0 && inv?.remainingActions > 0 && Math.random() < 0.8
    ? pick(fights)[0] : cs.findIndex((c) => c.tag === 'EndTurnButton')
  await api.update(gameId, L.answerBody(idx, me, g.scenarioSteps)).catch(() => {})
}

await ensureLogin()
for (const name of groups) {
  const G = GROUPS[name]
  const ctx = { group: name, scenario: G.scenario, players: G.players ?? 1 }
  let gameId
  try {
    gameId = await L.newGame(G.scenario, ctx.players)
    ctx.gameId = gameId
    let w = await toWindow(gameId, ctx)
    if (!w) { log({ kind: 'no-window', ...ctx }); continue }
    const iid = w.g.activeInvestigatorId
    for (const code of G.weapons) await L.putIntoPlay(gameId, iid, code)
    await L.raw(gameId, { tag: 'TakeResources', contents: [iid, 10, { tag: 'GameSource' }, false] })
    for (const code of G.enemies) await L.placeCard(gameId, iid, code)
    for (let n = 0; n < windows; n++) {
      w = await toWindow(gameId, { ...ctx, window: n })
      if (!w) break
      const here = w.g.investigators[w.g.activeInvestigatorId]?.location
      if (!Object.values(w.g.enemies).some((e) => e.placement?.contents === here || e.placement?.contents === w.g.activeInvestigatorId)) {
        await L.placeCard(gameId, w.g.activeInvestigatorId, pick(G.enemies))
        w = await toWindow(gameId, { ...ctx, window: n })
        if (!w) break
      }
      const tested = await checkWindow({ ...ctx, window: n }, gameId, w)
      if (tested < 0) break
      await moveOn(gameId, w)
    }
    console.log(`${name}: done (${gameId})`)
  } catch (e) {
    log({ kind: 'crash', ...ctx, error: String(e?.stack ?? e).slice(0, 400) })
    console.log(`${name}: crash ${String(e).slice(0, 200)}`)
  }
}

// Summary over results.jsonl (this run and any earlier ones in the same outDir).
const rows = (await import('node:fs')).readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
const tally = new Map()
for (const r of rows.filter((r) => r.kind === 'run' || r.kind === 'run2')) {
  const key = `${r.kind === 'run' ? r.ability : `${r.ability} -> ${r.followLabel}`} | ${r.kind === 'run' ? r.previewNext : 'after follow-up'}`
  const t = tally.get(key) ?? {}
  const v = r.status === 'ok' ? r.verdict : `${r.verdict} (${r.reason})`
  t[v] = (t[v] ?? 0) + 1
  tally.set(key, t)
}
console.log('\n| ability (-> follow-up) | first preview question | verdicts |\n|---|---|---|')
for (const [k, t] of [...tally].sort()) console.log(`| ${k.split(' | ').join(' | ')} | ${Object.entries(t).map(([v, n]) => `${v} ${n}`).join(', ')} |`)
const pct = (xs, p) => xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))] : '-'
const singles = rows.filter((r) => r.kind === 'run').map((r) => r.ms)
console.log(`\nsingle-run preview (HTTP round trip): n=${singles.length} median ${pct(singles, 0.5)}ms p95 ${pct(singles, 0.95)}ms max ${Math.max(...singles)}ms`)
const batches = rows.filter((r) => r.kind === 'batch')
for (const n of [...new Set(batches.map((b) => b.runs))].sort((a, b) => a - b)) {
  const ms = batches.filter((b) => b.runs === n).map((b) => b.ms)
  console.log(`batch of ${n} runs: n=${ms.length} median ${pct(ms, 0.5)}ms max ${Math.max(...ms)}ms`)
}
const deep = rows.filter((r) => r.kind === 'run2' && r.follow === 0)
if (deep.length) console.log(`two-answer batches: n=${deep.length} median ${pct(deep.map((r) => r.batchMs), 0.5)}ms for a median ${pct(deep.map((r) => r.runs), 0.5)} runs`)
for (const r of rows.filter((r) => r.kind === 'stop')) console.log(`stop: ${r.group} window ${r.window ?? '-'}: ${r.why}${r.last ? ` (${r.last})` : ''}`)
for (const kind of ['undo-failed', 'undo-differs', 'crash', 'no-window']) {
  const n = rows.filter((r) => r.kind === kind)
  if (n.length) console.log(`${kind}: ${n.length} ${n.map((r) => r.group).join(',')}`)
}
