// What the frontend answers for the player is never drawn. Roland fights the rats with Cookie's
// Custom .32's +2 row: the enemy-first script (useEnemyFirstFight) answers the engine's mode
// question and then its enemy question, both of which the 선택 창 would draw; then the rats fall
// and his muted reaction window is passed (Game.vue). Every animation frame records what is on
// screen: no 선택 창 (.fs--full) and no reaction tile may show in any of them.
// PROBE_GUN / PROBE_TILE try another weapon (01016 / 45: the .45, enemy step only).
import { id, enemy, fight } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const RATS = id(1011)
const GUN = id(1012)
export async function setup({ engine, debug }) {
  for (const m of [
    { tag: 'SetCardOption', contents: ['c01001', 'c01001', 'uiMuted', true] },
    debug.forceTokens(['Zero', 'Zero']),
    debug.createCard(GUN, process.env.PROBE_GUN || '08732'),
    debug.placeCard('c01001', GUN),
  ]) await engine.raw(m)
}

const PROBES = {
  targetBar: '.target-focus-tab',
  reactionTile: '.wide-tile--tone-reaction',
  dockPanel: '.reaction-stack-panel, .trigger-window-stage',
  dockSkip: '.skip-trigger-btn',
  testScreen: '.skill-test-focus-wrapper',
  choiceModal: '.choice-modal, .question-modal',
  picker: '.action-picker-backdrop',
  stageFull: '.fs--full',
  stageModal: '.fs--modal',
  enemyLit: '.engaged-enemy-thumb--actionable, .enemy--can-interact, [data-enemy-id][class*="can-interact"]',
}
const install = (probes) => {
  const log = (window.__flash = [])
  let last = ''
  const t0 = performance.now()
  const tick = () => {
    const bar = document.querySelector('.target-focus-tab__title')?.textContent?.trim()
    const on = Object.entries(probes).filter(([, sel]) => document.querySelector(sel)).map(([k]) => k).join(',') + (bar ? `:${bar}` : '') + (document.querySelector('.fs--full') ? `:FULL(${(document.querySelector('.fs--full').textContent || '').trim().slice(0, 60)})` : '')
    if (on !== last) { log.push([Math.round(performance.now() - t0), on]); last = on }
    window.__flashRaf = requestAnimationFrame(tick)
  }
  tick()
}

export const steps = [
  {
    name: 'a weapon fight with a mode, then a muted reaction: no 선택 창 and no reaction tile in any frame',
    run: async (c) => {
      const p = c.page('roland')
      for (const m of [debug.createCard(RATS, '01159'), debug.placeCard('c01001', RATS)]) await c.engine.raw(m)
      await c.until('the rats on the board', async () => (await enemy(c, '01159').catch(() => null)) !== null || 'not yet')
      for (const n of c.names) {
        const go = c.page(n).getByRole('button', { name: /계속/ }).first()
        await go.waitFor({ timeout: 5000 }).then(() => go.click()).catch(() => {})
      }
      await c.sleep(800)
      await p.evaluate(install, PROBES)
      const tags = new Set()
      let polling = true
      const poll = (async () => { while (polling) {
        const g = await c.engine.get(); const q = g.question?.[g.investigators.c01001.playerId]
        if (q) tags.add([...new Set((JSON.stringify(q).match(/"tag":"(FightLabel|AbilityLabel|SkipTriggersButton|EndTurnButton|TargetLabel)"/g) ?? []).map((x) => x.slice(7, -1)))].sort().join('+'))
        await c.sleep(25) } })()
      await fight(c, 'roland', (await enemy(c, '01159')).id, process.env.PROBE_TILE || '+2')
      await p.locator('.skill-test-focus-wrapper').first().waitFor({ timeout: 15000 })
      polling = false
      await poll
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('the toast', async () => {
        if (await p.locator('.muted-skip-toast, .st-pass-notice').count()) return true
        await p.locator('.skill-test-focus-wrapper .fs-primary', { hasText: '결과 적용' }).first().click({ timeout: 200 }).catch(() => {})
        return 'no toast'
      }, 25000)
      await c.sleep(1500)
      const log = await p.evaluate(() => { cancelAnimationFrame(window.__flashRaf); return window.__flash })
      const drawn = log.filter(([, on]) => /stageFull|stageModal|choiceModal|reactionTile|dockPanel/.test(on))
      if (!tags.has('FightLabel')) throw new Error(`the engine asked no enemy question: ${[...tags].join(' / ')}`)
      if (drawn.length) throw new Error(`drawn while answered for him: ${JSON.stringify(drawn).slice(0, 400)}`)
      return `engine asked: ${[...tags].join(' / ')} ;; ` + log.map(([t, on]) => `${t}ms [${on}]`).join(' → ')
    },
  },
  {
    name: 'undone back to the enemy question the script answered: it is drawn and waits for him; his press goes on',
    run: async (c) => {
      const p = c.page('roland')
      const enemyAsked = async () => {
        const g = await c.engine.get()
        return JSON.stringify(g.question?.[g.investigators.c01001.playerId] ?? {}).includes('"FightLabel"')
      }
      let undos = 0
      while (!(await enemyAsked())) {
        if (++undos > 10) throw new Error('ten undos and no enemy question')
        await c.until('the playback to end', async () => !(await c.read('roland')).playback || 'playing', 15000)
        await c.sleep(800)
        const before = (await c.engine.get()).scenarioSteps
        const box = await p.getByRole('button', { name: '되돌리기' }).first().boundingBox()
        await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await p.locator('.menu-items button', { hasText: '되돌리기' }).first().click()
        await c.until('the undo in', async () => ((await c.engine.get()).scenarioSteps < before ? true : 'not yet'), 10000)
      }
      const stage = p.locator('.fs--full', { hasText: '들끓는 쥐 떼' })
      await c.until('the enemy question drawn', async () => ((await stage.count()) ? true : 'not drawn'), 10000)
      await c.sleep(3000)
      if (!(await enemyAsked())) throw new Error('the enemy question was answered again by itself after the undo')
      if (!(await stage.count())) throw new Error('the enemy question went off screen')
      await p.screenshot({ path: `${c.outDir}/after-undo.png` })
      await c.press(stage.locator('button, [role="button"], .wide-tile', { hasText: '들끓는 쥐 떼' }).first())
      await c.until('the test screen', async () => ((await p.locator('.skill-test-focus-wrapper').count()) ? true : 'no test'), 15000)
      return `${undos} undo(s) back: drawn, waited 3 s, his press started the test`
    },
  },
]
