#!/usr/bin/env node
// The UI catalog: every screen the game draws, on every device, side by side in one page,
// grouped by the focus screen it shows (서피스). The groundwork for unifying the theme.
// Two sources:
//  - protocol fixtures (Game.vue `?hudFixture`, HudFixtureGallery): one shot per backend
//    Question and UI constructor, drawn on the Gathering board as roland. Synthetic: the
//    ChooseOne family carries every UI kind at once, so these show that every combination
//    has a screen, not how a real one looks. Plus a pill, playing a card, and a mockup of
//    Investigator.vue's full-card mode (no caller uses it; kept to look at).
//  - the question corpus (`?hudCorpus`: harness/corpus/view, one captured game state per
//    signature from triage.mjs --view): the combinations real play reaches, on their own board.
//  - the latest e2e run of each scenario on each device (its shots.json, written by run.mjs):
//    the screens only real flows reach (reels, playback, reveals, scenes).
//  - the pages outside a game (lobby, decks, cards, settings…), signed in as roland or as a guest.
//  - the screens before a game starts (settings, deck choice, setup questions), walked on the API.
//   node harness/e2e/catalog.mjs --base http://localhost:8301 [--device all|<list>] [--only fixtures|corpus|pages|setup]   capture, then build
//   node harness/e2e/catalog.mjs --build                                             build only
// Writes out/ui-catalog/index.html; the images stay where the runs wrote them.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importFixture } from './fixture.mjs'
import { openTable } from './table.mjs'
import { DEVICES } from './devices.mjs'
import { SEATS, loginSeat } from './seats.mjs'
import { request } from '../lib/api.mjs'
import { chromium } from 'playwright'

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

async function captureFixtures(base, device, mode = 'protocol') {
  const dir = resolve(out, `${CAPTURES[mode].prefix}-${device}`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const { gameId, tokens } = await importFixture(resolve(here, 'fixtures', 'gathering-3p.json'))
  const seat = SEATS[0]
  const table = await openTable({ base, gameId, device, seats: [{ ...seat, token: tokens[seat.name] }] })
  const page = table.seats[seat.name].page
  const shots = []
  // `kind` names the shot's section outright (a mockup), instead of reading it off the screen.
  async function snap(name, kind) {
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
    const file = `${String(shots.length + 1).padStart(2, '0')}-${name.replace(/[^\w@-]+/g, '_').slice(0, 80)}.png`
    await page.screenshot({ path: resolve(dir, file) })
    shots.push({ file, step: shots.length + 1, stepName: name, label: name, seat: seat.name, surfaces: kind ? [{ kind, label: name }] : screen.surfaces, modals: kind ? [] : modals, pills: screen.pills, playback: screen.playback })
    console.log(`${device} ${name}: ${kindOf(shots.at(-1))}`)
  }
  const missed = (what) => (e) => console.log(`${device}: no ${what} (${e.message.split('\n')[0]})`)
  if (mode === 'corpus') {
    // The gallery replaces the whole game with each captured state (Game.vue `replace`).
    const url = (q) => `${base}/#/games/${gameId}?hudCorpus&hudFixture=${encodeURIComponent(q)}`
    const names = JSON.parse(readFileSync(resolve(here, '../corpus/view/index.json'), 'utf8')).map((e) => e.name)
    await page.goto(url(names[0]))
    await page.reload()
    await page.waitForSelector('[data-testid=hud-fixture-gallery] option', { state: 'attached', timeout: 60000 })
    await page.addStyleTag({ content: '.hud-fixture-gallery{display:none!important}' })
    for (const name of names) {
      await retry(() => page.goto(url(name)))
      await snap(name)
    }
    writeFileSync(resolve(dir, 'shots.json'), JSON.stringify(shots, null, 1))
    await table.close()
    return
  }
  // Playing a card, on the real game (fixture mode has no dock): Roland's turn. A mouse opens the
  // action picker from the dock's play-card button; a finger (the dock folded away) taps the
  // card in hand, which opens its card view instead.
  await page.waitForSelector('[data-dock-category]', { timeout: 20000 }).catch(() => {})
  if (DEVICES[device].hasTouch) {
    await page.locator('.card--can-interact.in-hand').first().tap({ timeout: 10000 }).then(() => snap('Board/CardSheet'), missed('card view'))
    await page.locator('.card-sheet__close').first().tap({ timeout: 5000 }).catch(() => {})
  } else {
    await page.locator('[data-dock-category="playCard"]').first().click({ timeout: 10000 }).then(() => snap('Board/ActionPicker'), missed('action picker'))
  }
  // Investigator.vue's full-card mode, which no caller uses (all pass `portrait`): drawn with
  // Roland's own props over the board (dev server only: the page imports the component).
  const mock = await page.evaluate(async () => {
    let inst = document.querySelector('.portrait-container')?.__vueParentComponent
    while (inst && inst.type.__name !== 'Investigator') inst = inst.parent
    if (!inst) return 'no Investigator portrait on the board'
    const src = await (await fetch('/src/arkham/components/Investigator.vue')).text()
    const vueUrl = src.match(/from "([^"]*\/deps\/vue\.js\?v=[^"]+)"/)?.[1]
    if (!vueUrl) return 'no vue import in the served component'
    const { h, render } = await import(vueUrl)
    const { default: Investigator } = await import('/src/arkham/components/Investigator.vue')
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;overflow:auto;padding:16px;background:#1c1c22'
    document.body.append(box)
    const vnode = h(Investigator, { ...inst.props, portrait: false })
    vnode.appContext = inst.appContext
    render(vnode, box)
    return true
  }).catch((e) => e.message)
  if (mock === true) await snap('Mockup/Investigator full card', 'mockup')
  else console.log(`${device}: no investigator mockup (${mock})`)
  const url = (q) => `${base}/#/games/${gameId}?hudFixture=${encodeURIComponent(q)}`
  // The gallery mode is read once when the game view mounts: load the page with it.
  await page.goto(url('0'))
  await page.reload()
  await page.waitForSelector('[data-testid=hud-fixture-gallery] option', { state: 'attached', timeout: 60000 })
  await page.addStyleTag({ content: '.hud-fixture-gallery{display:none!important}' })
  const names = (await page.$$eval('[data-testid=hud-fixture-gallery] option', (os) => os.map((o) => o.textContent.replace(/^\d+ · /, ''))))
    .filter((n) => /^(Question|UI)\//.test(n))
  for (const name of names) {
    await retry(() => page.goto(url(name)))
    await snap(name)
  }
  // A pill: the generic choice screen minimised.
  await retry(() => page.goto(url('UI/Label')))
  await sleep(1500)
  await page.locator('.fs .fs-dismiss').first().click({ timeout: 5000 }).then(() => snap('Board/Pill'), missed('pill'))
  writeFileSync(resolve(dir, 'shots.json'), JSON.stringify(shots, null, 1))
  await table.close()
}

// The pages outside a game. `:deck` and `:game` stand for roland's first deck and a fresh game.
const PAGES = ['/', '/new-game', '/watch', '/decks', '/deck/:deck', '/cards', '/campaigns/new', '/achievements', '/settings', '/reports', '/reports/new', '/about', '/card-builder', '/card-builder/marketplace', '/games/:game/log', '/games/:game/replay']
const GUEST_PAGES = ['/sign-in', '/sign-up', '/password-reset']
// As e2e-admin, whom the dev database marks admin by hand (README); without it they are skipped.
const ADMIN_PAGES = ['/admin', '/admin/rooms', '/admin/archives', '/admin/stats', '/admin/notifications', '/admin/users', '/admin/submissions', '/admin/board', '/admin/board-3ed']

async function capturePages(base, device) {
  const dir = resolve(out, `ui-pages-${device}`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const { gameId, tokens } = await importFixture(resolve(here, 'fixtures', 'gathering-3p.json'))
  const token = tokens[SEATS[0].name]
  const decks = await request('GET', 'arkham/decks', { token })
  const deckId = (Array.isArray(decks) ? decks : decks?.decks ?? [])[0]?.id
  const browser = await chromium.launch()
  const shots = []
  const adminToken = await loginSeat('admin')
  for (const [seat, list] of [[SEATS[0].name, PAGES], ['guest', GUEST_PAGES], ['admin', ADMIN_PAGES]]) {
    const ctx = await browser.newContext({ ...DEVICES[device], locale: 'ko-KR' })
    if (seat !== 'guest') await ctx.addCookies([{ name: 'arkham-token', value: seat === 'admin' ? adminToken : token, url: base }])
    await ctx.addInitScript(() => localStorage.setItem('language', 'ko'))
    const page = await ctx.newPage()
    for (const p of list) {
      if (p.includes(':deck') && !deckId) { console.log(`${device} ${p}: roland has no deck`); continue }
      await retry(() => page.goto(`${base}/#${p.replace(':deck', deckId).replace(':game', gameId)}`))
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
      await sleep(1500)
      // The router sends a non-admin home.
      if (seat === 'admin' && !page.url().includes('#/admin')) { console.log(`${device}: e2e-admin is not an admin; admin pages skipped`); break }
      const file = `${String(shots.length + 1).padStart(2, '0')}-${p.replace(/[^\w-]+/g, '_')}.png`
      await page.screenshot({ path: resolve(dir, file) })
      const modals = await page.evaluate(() => [...document.querySelectorAll('.draggable, [data-card-sheet]')].filter((el) => el.getBoundingClientRect().width > 0).map((el) => ({ kind: el.matches('[data-card-sheet]') ? 'cardSheet' : 'draggable', label: (el.querySelector('.header-title')?.textContent ?? el.getAttribute('aria-label') ?? '').trim() })))
      shots.push({ file, step: shots.length + 1, stepName: p, label: p, seat, surfaces: [{ kind: 'page', label: p }], modals, pills: 0, playback: false })
      console.log(`${device} ${p}`)
    }
    await ctx.close()
  }
  writeFileSync(resolve(dir, 'shots.json'), JSON.stringify(shots, null, 1))
  await browser.close()
}

// The screens before a game starts, walked through on the API as the fixture builder does
// (fixture.mjs): roland holds every seat (Solo), first choice everywhere. A standalone
// Gathering from its settings to Roland's first turn, and a Night of the Zealot campaign's first screens.
const innerQuestion = (q) => (q?.tag === 'QuestionLabel' ? innerQuestion(q.question) : q)

async function captureSetup(base, devices) {
  const dirOf = (device) => resolve(out, `ui-setup-${device}`)
  for (const d of devices) {
    rmSync(dirOf(d), { recursive: true, force: true })
    mkdirSync(dirOf(d), { recursive: true })
  }
  const token = await loginSeat(SEATS[0].name)
  // The seats' decks, reused from roland's list (the fixture builder made them) rather than made again per run.
  const decks = await request('GET', 'arkham/decks', { token })
  const deckIds = SEATS.map((st) => decks.find((d) => d.list?.investigator_code === `c${st.investigator}`)?.id)
  if (deckIds.some((d) => !d)) throw new Error('setup: roland lacks a seat deck (run build-fixture.mjs once)')
  // One game walked once, every device shooting each step: a new game draws differently, so
  // a walk per device would not line its steps up.
  const browser = await chromium.launch()
  const pages = {}
  for (const d of devices) {
    const ctx = await browser.newContext({ ...DEVICES[d], locale: 'ko-KR' })
    await ctx.addCookies([{ name: 'arkham-token', value: token, url: base }])
    await ctx.addInitScript(() => localStorage.setItem('language', 'ko'))
    await ctx.route('**/tts', (r) => r.fulfill({ status: 200, body: '' }))
    pages[d] = await ctx.newPage()
  }
  const shots = Object.fromEntries(devices.map((d) => [d, []]))
  let n = 0
  for (const [label, campaignId, scenarioId, max] of [['standalone', null, '01104', 20], ['campaign', '01', null, 3]]) {
    const { id } = await request('POST', 'arkham/games', {
      token,
      body: {
        deckIds, playerCount: SEATS.length, campaignId, scenarioId, difficulty: 'Easy',
        campaignName: `e2e catalog ${label}`, multiplayerVariant: 'Solo', includeTarotReadings: false,
        options: [], ultimatumsAndBoons: [], achievementsEnabled: false, allowSpectators: false,
      },
    })
    const read = async () => (await request('GET', `arkham/games/${id}`, { token })).game
    // Answered before any page opens: a page sends default scenario settings on its own (never
    // showing them), and six pages sending it at once knock the game off its deck question.
    if (Object.values((await read()).question ?? {}).some((q) => q.tag === 'PickScenarioSettings')) {
      await request('PUT', `arkham/games/${id}`, { token, body: { tag: 'StandaloneSettingsAnswer', contents: [] } })
    }
    let before = 'none'
    for (let i = 0; i < max; i++) {
      // The engine takes an answer after the PUT returns: wait for a new question (10 s).
      let g = await read()
      for (let t = 0; t < 40 && [before, '{}'].includes(JSON.stringify(g.question ?? {})); t++) g = (await sleep(250), await read())
      before = JSON.stringify(g.question ?? {})
      const [pid, q] = Object.entries(g.question ?? {})[0] ?? []
      const tag = pid ? innerQuestion(q).tag : 'no question'
      const name = `${label} ${i + 1}. ${tag}`
      const file = `${String(n + 1).padStart(2, '0')}-${name.replace(/[^\w-]+/g, '_')}.png`
      const modals = {}
      await Promise.all(devices.map(async (d) => {
        const page = pages[d]
        await retry(() => page.goto(`${base}/#/games/${id}`))
        await page.reload()
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
        await sleep(2500)
        await page.screenshot({ path: resolve(dirOf(d), file) })
        modals[d] = await page.evaluate(() => [...document.querySelectorAll('.draggable, [data-card-sheet]')].filter((el) => el.getBoundingClientRect().width > 0).map((el) => ({ kind: el.matches('[data-card-sheet]') ? 'cardSheet' : 'draggable', label: (el.querySelector('.header-title')?.textContent ?? el.getAttribute('aria-label') ?? '').trim() })))
      }))
      // A page may answer on its own (it sends default scenario settings): then the shots show
      // the next question, not `tag`. Drop them; the next round shoots that question.
      if (JSON.stringify((await read()).question ?? {}) !== before) {
        for (const d of devices) rmSync(resolve(dirOf(d), file), { force: true })
        console.log(`${name}: answered by the page itself`)
        continue
      }
      n++
      for (const d of devices) shots[d].push({ file, step: n, stepName: name, label: name, seat: SEATS[0].name, surfaces: [{ kind: 'setup', label: tag }], modals: modals[d], pills: 0, playback: false })
      console.log(name)
      // ContinueCampaign is answered with a campaign step (ContinueCampaign.vue), not walked here.
      if (!pid || ['PlayerWindowChooseOne', 'PickCampaignSettings', 'ContinueCampaign'].includes(tag)) break
      if (tag === 'ChooseDeck') {
        // Seats are dealt decks in question order; the deck picks the investigator.
        for (const [k, seatPid] of Object.keys(g.question).entries()) {
          await request('PUT', `arkham/games/${id}`, { token, body: { tag: 'DeckAnswer', deckId: deckIds[k], playerId: seatPid, overlay: null } })
        }
      } else {
        const iid = Object.values(g.investigators ?? {}).find((v) => v.playerId === pid)?.id
        await request('PUT', `arkham/games/${id}`, { token, body: { tag: 'Answer', contents: { choice: 0, investigatorId: iid } } })
      }
    }
  }
  for (const d of devices) writeFileSync(resolve(dirOf(d), 'shots.json'), JSON.stringify(shots[d], null, 1))
  await browser.close()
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
  choiceWindow: '선택 창 (ChoiceModal)',
  forcedTriggers: '강제 능력 (forcedTriggers)',
  cardSheet: '카드 보기 (CardSheet: 폰에서 카드 탭)',
  draggable: '드래그 창 (Draggable: FocusStage 밖의 업스트림 모달)',
  playback: '재생 (재생 모달·단계진행·장면)',
  pill: '알약 (최소화된 포커스 화면)',
  board: '보드 (포커스 화면 없음)',
  page: '게임 밖 페이지',
  setup: '게임 시작 전 (설정·덱 선택·준비)',
  mockup: '목업 (쓰이지 않는 분기, 참고용)',
}

// This script's own captures (the rest are e2e runs), in the order their rows come after the e2e ones.
const CAPTURES = {
  corpus: { prefix: 'ui-corpus', name: '실제 조합 (코퍼스)', about: '백엔드 실제 플레이(무작위 진행)에서 나온 질문 조합마다 하나, 그 게임 보드 그대로' },
  protocol: { prefix: 'ui-fixtures', name: '전체 조합 샘플 (합성)', about: '백엔드 Question/UI 생성자마다 하나를 개모임 보드 위 roland 화면에. ChooseOne 계열은 모든 UI 종류를 한꺼번에 담은 합성 질문이라 실제로는 오지 않는 모양이지만, 모든 조합에 화면이 있는지 보는 용도. 행동 선택·카드 보기·알약·목업도 여기서' },
  pages: { prefix: 'ui-pages', name: '게임 밖 페이지', about: 'roland로 로그인, 로그인 화면들은 손님, 관리자 화면은 e2e-admin' },
  setup: { prefix: 'ui-setup', name: '게임 시작 전 (API로 진행)', about: '개모임 단독 게임을 덱 선택부터 첫 차례까지, 밤의 열성 캠페인의 첫 화면들. 모두 첫 선택지로 진행' },
}
const rank = (source) => Object.keys(CAPTURES).indexOf(source)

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
  for (const [source, { prefix }] of Object.entries(CAPTURES)) {
    for (const device of Object.keys(DEVICES)) {
      const dir = `${prefix}-${device}`
      if (existsSync(resolve(out, dir, 'shots.json'))) latest.set(`${source}|${device}`, { source, device, stamp: '', dir })
    }
  }
  // row key → { source, title, seat, kind, cells: { device: {src, surfaces} } }
  const rows = new Map()
  for (const run of latest.values()) {
    for (const s of JSON.parse(readFileSync(resolve(out, run.dir, 'shots.json'), 'utf8'))) {
      // Captures match across devices by name (a device can miss a shot, shifting the numbers); e2e steps by number.
      const key = CAPTURES[run.source] ? `${run.source}|${s.label}|${s.seat}` : `${run.source}|${s.step}|${s.label}|${s.seat}`
      if (!rows.has(key)) rows.set(key, { source: run.source, step: s.step, stepName: s.stepName, label: s.label, seat: s.seat, cells: {} })
      rows.get(key).cells[run.device] = { src: `../${run.dir}/${s.file}`, kind: kindOf(s), surfaces: s.surfaces, modals: s.modals ?? [], fail: s.label === 'FAIL' }
    }
  }
  // A row sits in the section of what desktop shows (else the first device that has it). Of a
  // step's seats, only those showing something another seat of that step doesn't are kept.
  const sections = new Map()
  const seen = new Set()
  const sorted = [...rows.values()].sort((a, b) => rank(a.source) - rank(b.source) || a.source.localeCompare(b.source) || a.step - b.step || SEATS.findIndex((x) => x.name === a.seat) - SEATS.findIndex((x) => x.name === b.seat))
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
  const rowHtml = (r) => `<article class="row" data-source="${CAPTURES[r.source] ? r.source : 'e2e'}">
  <header><strong>${esc(CAPTURES[r.source] ? r.label : `${r.source} · ${r.step}. ${r.stepName}`)}</strong>
  <small>${CAPTURES[r.source] ? CAPTURES[r.source].name : `shot “${esc(r.label)}”`} · ${esc(r.seat)} 화면 · ${esc([...(Object.values(r.cells)[0].surfaces ?? []), ...(Object.values(r.cells)[0].modals ?? [])].map((s) => s.label).filter(Boolean).join(' / '))}</small></header>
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
${['e2e', ...Object.keys(CAPTURES)].map((k) => `body.hide-${k} [data-source=${k}]`).join(',')}{display:none}
</style></head><body><main>
<h1>UI 카탈로그 — 기기별 화면</h1>
<p class="meta">${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC 생성 · 기기: ${devs.map((d) => `${d} ${DEVICES[d].viewport.width}×${DEVICES[d].viewport.height}`).join(', ')}<br>
행 하나 = 같은 장면을 기기별로. 출처: <b>e2e</b>(시나리오별 최신 실행의 단계 스크린샷)${Object.values(CAPTURES).map((c) => `, <b>${c.name}</b>(${c.about})`).join('')}. 기기마다 다른 서피스가 뜨면 칸 아래 주황 글씨로 표시합니다. 이미지를 누르면 원본이 열립니다.</p>
<nav class="filter">${[['e2e', 'e2e'], ...Object.entries(CAPTURES).map(([k, c]) => [k, c.name])].map(([k, name]) => `<label><input type="checkbox" checked onchange="document.body.classList.toggle('hide-${k}',!this.checked)"> ${esc(name)}</label>`).join('\n')}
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
  const only = opt('only')
  for (const d of devices) {
    if (!only || only === 'fixtures') await captureFixtures(base, d)
    // Only once harness/corpus/view holds a triage (README: Question corpus triage).
    if ((!only || only === 'corpus') && existsSync(resolve(here, '../corpus/view/index.json'))) await captureFixtures(base, d, 'corpus')
    if (!only || only === 'pages') await capturePages(base, d)
  }
  if (!only || only === 'setup') await captureSetup(base, devices)
}
build()
