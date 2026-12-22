// Peril: while Roland resolves a Peril card, the other windows show neither the card nor what it
// asks (interpreter/peril.ts). Hunting Shadow asks for a choice, Marked by the Sign for a test.
//   - only Roland's window reveals the card; the others' turn indicator says he resolves a Peril
//     card and copies no choices;
//   - the card he looks at (shared focus) stands over his tab as an encounter back;
//   - the others see the test without its card: a back and "위험 카드", with the skill, the
//     difficulty and the result;
//   - a reload and an undo of it show the others the same.
// A leak is flagged, not thrown, so a run on code that leaks still shoots every screen.
import { id, surface } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'

const SHADOW = { id: id(971), code: '01135', name: '추적해오는 그림자' }
const SIGN = { id: id(972), code: '03104', name: '황색 표식으로 낙인찍히다' }
const OTHERS = ['daisy', 'wendy']

export async function setup({ engine }) {
  // Hunting Shadow asks only of someone who has a clue to spend.
  await engine.raw(debug.investigatorTokens('c01001', 'Clue', 1))
  for (const card of [SIGN, SHADOW]) {
    await engine.raw(debug.createCard(card.id, card.code))
    await engine.raw(debug.toEncounterTop(card.id))
  }
}

// Where a window shows the card, by face or by name, its log included.
const traces = (c, seat, card) =>
  c.page(seat).evaluate(({ code, name }) => {
    const out = []
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('script, style')) continue
      const attrs = [...el.attributes].filter((a) => a.name !== 'data-entity-id' && a.value.includes(code)).map((a) => `${a.name}=${a.value.slice(0, 80)}`)
      const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.includes(name))
      if (attrs.length || text) out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${attrs.join(' ')}${text ? ' (name)' : ''}`)
    }
    return out
  }, card)

async function noTrace(c, card, when) {
  for (const n of OTHERS) {
    const t = await traces(c, n, card)
    if (t.length) c.flag(`${when}: ${n}'s window shows ${card.name}: ${t.slice(0, 4).join('; ')}`)
  }
}

const indicator = (c, seat) => c.page(seat).evaluate(() => ({
  line: document.querySelector('.turn-indicator__line')?.textContent.trim() ?? '',
  rows: document.querySelectorAll('.turn-indicator__row').length,
}))

async function indicatorsHide(c, when) {
  for (const n of OTHERS) {
    const got = await indicator(c, n)
    if (got.line !== '위험 카드를 해결하는 중' || got.rows > 0) c.flag(`${when}: ${n}'s turn indicator says ${JSON.stringify(got)}`)
  }
}

async function draw(c, card) {
  await c.engine.raw(debug.drawEncounter('c01001'))
  await c.until(`Roland's reveal of ${card.name}`, async () => surface(await c.read('roland'), 'cardReveal')?.label.includes(card.name) || 'no reveal', 30000)
  await c.sleep(1500) // where the other windows would show it, it comes a moment after the drawer's
}

async function closeReveals(c) {
  for (const n of c.names) {
    const ok = c.page(n).locator('.crf-backdrop .crf-continue-btn')
    if (await ok.count()) await c.press(ok.first())
  }
}

const onlyRolandReveals = async (c) => {
  for (const n of OTHERS) if (surface(await c.read(n), 'cardReveal')) c.flag(`${n}'s window reveals the card`)
}

const choice = (p) => p.locator('.gc-backdrop .wide-tile, .choice-modal-stage .wide-tile, .gc-backdrop button')

export const steps = [
  {
    name: "Roland draws Hunting Shadow (Peril): only his window reveals it, the others say he resolves a Peril card",
    shot: 'reveal',
    run: async (c) => {
      await c.decides('roland')
      // Daisy's page is still loading the card defs, which say what Peril is.
      const p = c.page('daisy')
      const DEFS = /\/arkham\/cards(\?|$)/
      let late = 0
      await p.route(DEFS, async (r) => { late++; await c.sleep(9000); await r.continue().catch(() => {}) })
      await p.reload()
      await p.locator('.location-cards').first().waitFor({ timeout: 20000 })
      await draw(c, SHADOW)
      if (!late) c.flag('the card defs were not held back: the race is not tested')
      if (surface(await c.read('daisy'), 'cardReveal')) c.flag("daisy's window reveals the card before its defs are in")
      await c.sleep(9000)
      await p.unroute(DEFS)
      await onlyRolandReveals(c)
      await noTrace(c, SHADOW, 'revealed')
      await indicatorsHide(c, 'revealed')
    },
  },
  {
    name: 'Its choice is in his window alone: no copy of it in the others',
    shot: 'choice',
    run: async (c) => {
      await closeReveals(c)
      await c.until("Roland's choice", async () => !!surface(await c.read('roland'), 'genericChoice') || !!surface(await c.read('roland'), 'choiceWindow') || JSON.stringify((await c.read('roland')).surfaces), 20000)
      await noTrace(c, SHADOW, 'choosing')
      await indicatorsHide(c, 'choosing')
    },
  },
  {
    name: "Daisy's reload shows the same",
    run: async (c) => {
      await c.reloadSame('daisy')
      await noTrace(c, SHADOW, 'reloaded')
      await indicatorsHide(c, 'reloaded')
    },
  },
  {
    name: 'He takes the 2 damage: still a Peril card to the others while he assigns it',
    run: async (c) => {
      await c.answer('roland', (p) => choice(p).filter({ hasText: '피해' }).first())
      await c.until("Roland's damage", async () => !!surface(await c.read('roland'), 'damageAssignment') || JSON.stringify((await c.read('roland')).surfaces), 20000)
      await noTrace(c, SHADOW, 'assigning')
      await indicatorsHide(c, 'assigning')
    },
  },
  {
    name: 'He undoes it, back to the choice: still a Peril card to the others',
    run: async (c) => {
      const before = (await c.engine.get()).scenarioSteps
      const p = c.page('roland')
      const box = await p.getByRole('button', { name: '되돌리기' }).first().boundingBox()
      await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await p.locator('.menu-items button', { hasText: '되돌리기' }).first().click()
      await c.until('the undo in', async () => (await c.engine.get()).scenarioSteps < before || 'not yet')
      await c.until("Roland's choice again", async () => (await choice(p).filter({ hasText: '피해' }).count()) > 0 || 'not yet', 20000)
      await c.sleep(1000)
      await noTrace(c, SHADOW, 'undone')
      await indicatorsHide(c, 'undone')
    },
  },
  {
    name: 'He takes it again: Hunting Shadow is open to all once discarded',
    run: async (c) => {
      await c.answer('roland', (p) => choice(p).filter({ hasText: '피해' }).first())
      await c.until("Roland's damage", async () => !!surface(await c.read('roland'), 'damageAssignment') || JSON.stringify((await c.read('roland')).surfaces), 20000)
      // The last point is held to be seen, its button disabled meanwhile: press while one is open.
      const point = c.page('roland').locator('.damage-soak-backdrop .assign-btn--damage:enabled')
      await c.until('Hunting Shadow discarded', async () => {
        if (await point.count()) await point.first().click({ timeout: 1000 }).catch(() => {})
        return !Object.values((await c.engine.get()).treacheries).some((t) => t.cardId === SHADOW.id) || 'still in play'
      }, 20000)
      await c.decides('roland')
      for (const n of OTHERS) {
        const got = await indicator(c, n)
        if (got.line.includes('위험')) throw new Error(`${n} still says ${got.line}`)
      }
      // The next Peril card says the same line again: let this one's end stand past the recorder's
      // flicker window (recorder.mjs), or the two draws read as a screen gone back.
      await c.sleep(1200)
    },
  },
  {
    name: 'He draws Marked by the Sign (Peril): the others see its test with a back for a card, the skill and the difficulty',
    shot: 'test',
    run: async (c) => {
      await c.engine.raw(debug.forceTokens(['AutoFail']))
      // The cause shown before the test screen opens (SkillTestIntro) is gone in a second: record it.
      for (const n of OTHERS)
        await c.page(n).evaluate(() => {
          const seen = (window.__cause = [])
          const rows = (window.__rows = [])
          const tick = () => {
            const el = document.querySelector('.st-cause-card')
            if (el && !seen.includes(el.innerHTML)) seen.push(el.innerHTML)
            const row = document.querySelector('.action-announcer')?.innerHTML
            if (row && !rows.includes(row)) rows.push(row)
            requestAnimationFrame(tick)
          }
          tick()
        })
      await draw(c, SIGN)
      await onlyRolandReveals(c)
      await noTrace(c, SIGN, 'test revealed')
      await closeReveals(c)
      for (const n of c.names) await c.until(`the test in ${n}'s window`, async () => !!surface(await c.read(n), 'skillTest') || JSON.stringify((await c.read(n)).surfaces), 30000)
      await c.settled('daisy')
      for (const n of OTHERS) {
        const seen = await c.page(n).evaluate(() => window.__cause)
        if (!seen.length || seen.some((h) => h.includes(SIGN.code) || h.includes(SIGN.name) || !h.includes('위험 카드'))) c.flag(`${n}'s cause card before the test: ${JSON.stringify(seen).slice(0, 400)}`)
        const played = await c.page(n).evaluate(() => window.__rows)
        if (played.some((h) => h.includes(SIGN.code) || h.includes(SIGN.name))) c.flag(`${n}'s playback of the test names the card`)
        const line = c.page(n).locator('.game-log__list', { hasText: '위험 카드 상대' })
        if (!c.touch && !(await line.count())) c.flag(`${n}'s log has no "위험 카드 상대 … 테스트" row`)
      }
      await noTrace(c, SIGN, 'testing')
      const head = async (n) => (await c.page(n).locator('.skill-test-focus-wrapper .st-cause-line').innerText()).replace(/\s+/g, ' ').trim()
      const heads = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, await head(n)])))
      if (!heads.roland.includes(SIGN.name)) throw new Error(`Roland's own test does not name it: ${heads.roland}`)
      for (const n of OTHERS) if (!heads[n].includes('위험 카드')) c.flag(`${n}'s test says ${heads[n]}`)
      return JSON.stringify(heads)
    },
  },
  {
    name: 'The card Roland looks at in his test stands over his tab in the others as an encounter back',
    run: async (c) => {
      if (c.touch) return 'a finger has no hover to share'
      await c.page('roland').locator('.skill-test-focus-wrapper .st-target-card').first().hover({ timeout: 5000 })
      for (const n of OTHERS) {
        const tile = c.page(n).locator('.peer-focus__card')
        await c.until(`Roland's look in ${n}'s window`, async () => (await tile.count()) === 1 || 'no tile', 10000)
        const html = await tile.evaluate((el) => el.outerHTML)
        if (!/back/.test(html) || html.includes(SIGN.code)) c.flag(`${n}'s tile over Roland's tab is not a back: ${html.slice(0, 300)}`)
      }
      await noTrace(c, SIGN, 'looked at')
      await c.shot('looked-at')
      await c.page('roland').mouse.move(2, 898)
      return 'the tile over his tab is an encounter back'
    },
  },
  {
    name: "Wendy's reload shows the same test",
    run: async (c) => {
      await c.reloadSame('wendy')
      await noTrace(c, SIGN, 'test reloaded')
    },
  },
]
