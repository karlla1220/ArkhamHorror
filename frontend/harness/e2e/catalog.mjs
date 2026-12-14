#!/usr/bin/env node
// The UI catalog: every screen the game draws, on every device, side by side in one page,
// grouped by the focus screen it shows (서피스). The groundwork for unifying the theme.
// Two sources:
//  - protocol fixtures (Game.vue `?hudFixture`, HudFixtureGallery): one shot per backend
//    Question and UI constructor, drawn on the Gathering board as roland. Captured here.
//  - the latest e2e run of each scenario on each device (its shots.json, written by run.mjs):
//    the screens only real flows reach (reels, playback, reveals, scenes).
//   node harness/e2e/catalog.mjs --base http://localhost:8301 [--device all|<list>]   capture fixtures, then build
//   node harness/e2e/catalog.mjs --build                                             build only
// Writes out/ui-catalog/index.html; the images stay where the runs wrote them.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importFixture } from './fixture.mjs'
import { openTable } from './table.mjs'
import { DEVICES } from './devices.mjs'
import { SEATS } from './seats.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const out = resolve(here, 'out')
const args = process.argv.slice(2)
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// A read that lands on a navigation (some fixtures make the app route) tries again.
async function retry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn() } catch (e) { if (i >= 4) throw e; await sleep(700) }
  }
}
const deviceArg = opt('device', 'all')
const devices = deviceArg === 'all' ? Object.keys(DEVICES) : deviceArg.split(',')

async function captureFixtures(base, device) {
  const dir = resolve(out, `ui-fixtures-${device}`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const { gameId, tokens } = await importFixture(resolve(here, 'fixtures', 'gathering-3p.json'))
  const seat = SEATS[0]
  const table = await openTable({ base, gameId, device, seats: [{ ...seat, token: tokens[seat.name] }] })
  const page = table.seats[seat.name].page
  const url = (q) => `${base}/#/games/${gameId}?hudFixture=${encodeURIComponent(q)}`
  // The gallery mode is read once when the game view mounts: load the page with it.
  await page.goto(url('0'))
  await page.reload()
  await page.waitForSelector('[data-testid=hud-fixture-gallery] option', { state: 'attached', timeout: 60000 })
  await page.addStyleTag({ content: '.hud-fixture-gallery{display:none!important}' })
  const names = (await page.$$eval('[data-testid=hud-fixture-gallery] option', (os) => os.map((o) => o.textContent.replace(/^\d+ · /, ''))))
    .filter((n) => /^(Question|UI)\//.test(n))
  const shots = []
  for (const [i, name] of names.entries()) {
    await retry(() => page.goto(url(name)))
    // Settled: two reads 600 ms apart agree (a stage's entrance runs a few hundred ms).
    let prev = ''
    for (let t = 0; t < 10; t++) {
      await sleep(600)
      const now = JSON.stringify(await retry(() => table.read(seat.name)))
      if (now === prev) break
      prev = now
    }
    const screen = await retry(() => table.read(seat.name))
    const modals = await retry(() => table.modals(seat.name))
    const file = `${String(i + 1).padStart(2, '0')}-${name.replace(/[^\w@-]+/g, '_')}.png`
    await page.screenshot({ path: resolve(dir, file) })
    shots.push({ file, step: i + 1, stepName: name, label: name, seat: seat.name, surfaces: screen.surfaces, modals, pills: screen.pills, playback: screen.playback })
    console.log(`${device} ${name}: ${[...screen.surfaces, ...modals].map((s) => s.kind).join('+') || 'board'}`)
  }
  writeFileSync(resolve(dir, 'shots.json'), JSON.stringify(shots, null, 1))
  await table.close()
}

// One shot's section: what covers most of the screen. A focus stage, then a draggable window,
// then the bars and docks (target prompt, reaction stack, draw spotlight), else playback, a pill, the bare board.
const DOCKS = ['targetPrompt', 'triggers', 'drawSpotlight']
const kindOf = (s) => s.surfaces.find((x) => !DOCKS.includes(x.kind))?.kind ?? s.modals?.[0]?.kind ?? s.surfaces[0]?.kind ?? (s.playback ? 'playback' : s.pills ? 'pill' : 'board')

const KINDS = {
  skillTest: '스킬 테스트',
  damageAssignment: '피해/공포 할당',
  cardReveal: '공개 (Read · ChooseOneWizard)',
  agendaAct: '진행 장면 (agenda/act)',
  genericChoice: '선택 화면 (genericChoice)',
  targetPrompt: '대상 선택 (targetPrompt)',
  triggers: '반응 스택 (triggers)',
  drawSpotlight: '뽑은 카드 (spotlight)',
  actionPicker: '행동 선택 (actionPicker)',
  draggable: '드래그 창 (Draggable: FocusStage 밖의 업스트림 모달)',
  playback: '재생 (재생 모달·단계진행·장면)',
  pill: '알약 (최소화된 포커스 화면)',
  board: '보드 (포커스 화면 없음)',
}

function build() {
  // Latest e2e run of each scenario × device that wrote shots.json, plus the fixture captures.
  const stamp = new RegExp(`^(.+)-(${Object.keys(DEVICES).join('|')})-(\\d{4}-.+)$`)
  const latest = new Map()
  for (const d of readdirSync(out, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    const m = d.name.match(stamp)
    if (!m || !existsSync(resolve(out, d.name, 'shots.json'))) continue
    const key = `${m[1]}|${m[2]}`
    if (!latest.has(key) || latest.get(key).stamp < m[3]) latest.set(key, { source: m[1], device: m[2], stamp: m[3], dir: d.name })
  }
  for (const device of Object.keys(DEVICES)) {
    const dir = `ui-fixtures-${device}`
    if (existsSync(resolve(out, dir, 'shots.json'))) latest.set(`protocol|${device}`, { source: 'protocol', device, stamp: '', dir })
  }
  // row key → { source, title, seat, kind, cells: { device: {src, surfaces} } }
  const rows = new Map()
  for (const run of latest.values()) {
    for (const s of JSON.parse(readFileSync(resolve(out, run.dir, 'shots.json'), 'utf8'))) {
      const key = `${run.source}|${s.step}|${s.label}|${s.seat}`
      if (!rows.has(key)) rows.set(key, { source: run.source, step: s.step, stepName: s.stepName, label: s.label, seat: s.seat, cells: {} })
      rows.get(key).cells[run.device] = { src: `../${run.dir}/${s.file}`, kind: kindOf(s), surfaces: s.surfaces, modals: s.modals ?? [], fail: s.label === 'FAIL' }
    }
  }
  // A row sits in the section of what desktop shows (else the first device that has it). Of a
  // step's seats, only those showing something another seat of that step doesn't are kept.
  const sections = new Map()
  const seen = new Set()
  const sorted = [...rows.values()].sort((a, b) => (a.source === 'protocol') - (b.source === 'protocol') || a.source.localeCompare(b.source) || a.step - b.step || SEATS.findIndex((x) => x.name === a.seat) - SEATS.findIndex((x) => x.name === b.seat))
  for (const r of sorted) {
    const first = r.cells.desktop ?? Object.values(r.cells)[0]
    r.kind = first.kind
    const stepKey = `${r.source}|${r.step}|${r.label}|${r.kind}`
    if (seen.has(stepKey)) continue
    seen.add(stepKey)
    if (!sections.has(r.kind)) sections.set(r.kind, [])
    sections.get(r.kind).push(r)
  }
  const order = [...Object.keys(KINDS), ...[...sections.keys()].filter((k) => !KINDS[k]).sort()]
  const devs = Object.keys(DEVICES)
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const kindName = (k) => KINDS[k] ?? `${k} (분류 없음)`
  const cell = (r, d) => {
    const c = r.cells[d]
    if (!c) return `<div class="cell none"><span>${d}</span><em>촬영 없음</em></div>`
    const differs = c.kind !== r.kind ? `<b class="tag">${esc(kindName(c.kind))}</b>` : ''
    return `<a class="cell${c.fail ? ' fail' : ''}" href="${esc(c.src)}" target="_blank"><img loading="lazy" src="${esc(c.src)}" alt="${esc(`${r.label} ${d}`)}"><span>${d}${c.fail ? ' · 실패 장면' : ''}</span>${differs}</a>`
  }
  const rowHtml = (r) => `<article class="row" data-source="${r.source === 'protocol' ? 'protocol' : 'e2e'}">
  <header><strong>${esc(r.source === 'protocol' ? r.label : `${r.source} · ${r.step}. ${r.stepName}`)}</strong>
  <small>${r.source === 'protocol' ? '프로토콜 샘플' : `shot “${esc(r.label)}”`} · ${esc(r.seat)} 화면 · ${esc([...(Object.values(r.cells)[0].surfaces ?? []), ...(Object.values(r.cells)[0].modals ?? [])].map((s) => s.label).filter(Boolean).join(' / '))}</small></header>
  <div class="cells">${devs.map((d) => cell(r, d)).join('')}</div></article>`
  const present = order.filter((k) => sections.has(k))
  const missing = Object.keys(KINDS).filter((k) => !sections.has(k))
  const coverage = `<table><tr><th>서피스</th><th>행</th>${devs.map((d) => `<th>${d}</th>`).join('')}</tr>${present.map((k) => `<tr><td><a href="#${k}">${esc(kindName(k))}</a></td><td>${sections.get(k).length}</td>${devs.map((d) => `<td>${sections.get(k).filter((r) => r.cells[d]).length}</td>`).join('')}</tr>`).join('')}</table>`
  const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>UI 카탈로그</title><style>
body{margin:0;font:14px/1.45 system-ui,sans-serif;background:#16161a;color:#e8e6e1}
main{padding:20px 28px}h1{margin:0 0 4px}h2{margin:36px 0 10px;padding-top:8px;border-top:1px solid #333}
.meta{color:#9a978f}table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #333;padding:3px 10px;text-align:right}td:first-child,th:first-child{text-align:left}
a{color:#c9b98a}nav.filter{position:sticky;top:0;background:#16161acc;backdrop-filter:blur(6px);padding:8px 0;z-index:2}
.row{margin:14px 0 22px}.row header small{display:block;color:#9a978f}
.cells{display:flex;gap:10px;overflow-x:auto;align-items:flex-start;padding:6px 0}
.cell{flex:none;display:flex;flex-direction:column;gap:3px;color:#bbb;text-decoration:none;font-size:12px}
.cell img{height:var(--h,300px);border:1px solid #333;border-radius:4px;background:#000}
.cell.none{height:var(--h,300px);width:120px;border:1px dashed #333;border-radius:4px;justify-content:center;align-items:center;color:#666}
.cell.fail img{border-color:#c44}.tag{color:#e0a050;font-weight:normal}
body.hide-protocol [data-source=protocol],body.hide-e2e [data-source=e2e]{display:none}
</style></head><body><main>
<h1>UI 카탈로그 — 기기별 화면</h1>
<p class="meta">${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC 생성 · 기기: ${devs.map((d) => `${d} ${DEVICES[d].viewport.width}×${DEVICES[d].viewport.height}`).join(', ')}<br>
행 하나 = 같은 장면을 기기별로. 출처는 두 가지: <b>프로토콜 샘플</b>(백엔드 Question/UI 생성자마다 하나, 개모임 보드 위 roland 화면)과 <b>e2e</b>(시나리오별 최신 실행의 단계 스크린샷). 기기마다 다른 서피스가 뜨면 칸 아래 주황 글씨로 표시합니다. 이미지를 누르면 원본이 열립니다.</p>
<nav class="filter"><label><input type="checkbox" checked onchange="document.body.classList.toggle('hide-protocol',!this.checked)"> 프로토콜 샘플</label>
<label><input type="checkbox" checked onchange="document.body.classList.toggle('hide-e2e',!this.checked)"> e2e</label>
· 크기 <input type="range" min="140" max="700" value="300" oninput="document.body.style.setProperty('--h',this.value+'px')">
· ${present.map((k) => `<a href="#${k}">${esc(KINDS[k] ? KINDS[k].split(' (')[0] : k)}</a>`).join(' · ')}</nav>
${coverage}
${missing.length ? `<p class="meta">이번 촬영에 없는 서피스: ${missing.map((k) => esc(kindName(k))).join(', ')}</p>` : ''}
${present.map((k) => `<section id="${k}"><h2>${esc(kindName(k))} <small class="meta">${sections.get(k).length}</small></h2>${sections.get(k).map(rowHtml).join('\n')}</section>`).join('\n')}
</main></body></html>`
  mkdirSync(resolve(out, 'ui-catalog'), { recursive: true })
  const file = resolve(out, 'ui-catalog', 'index.html')
  writeFileSync(file, html)
  console.log(`${[...sections.values()].flat().length} rows in ${present.length} sections — ${file}`)
}

if (!args.includes('--build')) {
  const base = opt('base')
  if (!base) {
    console.error('usage: node harness/e2e/catalog.mjs --base <frontend url> [--device all|<list>] | --build')
    process.exit(2)
  }
  for (const d of devices) await captureFixtures(base, d)
}
build()
