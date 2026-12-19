// An attack far off the map's view: the map scrolls there, the camera zooms in, and only then is
// anything struck. Nothing of the map moves while the attacker strikes (an enemy's strike, on from
// its held wind-up, once re-aimed the camera and the hit landed in the middle of that move), and the
// map stands where it was once the cut-in is over (its drag margins were once wiped with the camera). The connection lines stay on their cards all the while, drawn again or not.
import { id } from '../steps.mjs'

export const fixture = 'curtain-call-3p.json'
const PRIEST = id(62)
let enemyId

export async function setup({ engine, debug }) {
  await engine.raw(debug.createCard(PRIEST, '01116'))
  await engine.raw(debug.placeCard('c01001', PRIEST))
  enemyId = Object.values((await engine.get()).enemies).find((e) => e.cardId === PRIEST).id
}

// Each frame: the map's scroll and camera, the attacker's part, whether a hit's FX is on.
const probe = () => {
  const frames = (window.__camera = [])
  const scroller = document.querySelector('.location-cards-scroller')
  // Where the first connection line starts, from the nearest location's corner, in card widths.
  const lineOnCard = () => {
    const core = document.querySelector('.connections-svg .strand-core')
    if (!core) return null
    const pt = core.getPointAtLength(0).matrixTransform(core.getScreenCTM())
    const r = [...document.querySelectorAll('.location-cards > .location-cell')].map((c) => c.getBoundingClientRect())
      .sort((a, b) => Math.hypot(pt.x - a.left - a.width / 2, pt.y - a.top - a.height / 2) - Math.hypot(pt.x - b.left - b.width / 2, pt.y - b.top - b.height / 2))[0]
    return r && [(pt.x - r.left) / r.width, (pt.y - r.top) / r.width]
  }
  // The board changes while the camera is in (a card's class): the lines are measured and drawn again.
  setInterval(() => document.querySelector('.location-cards .location-cell')?.classList.toggle('e2e-nudge'), 200)
  const tick = () => {
    frames.push({
      scroll: `${Math.round(scroller.scrollLeft)},${Math.round(scroller.scrollTop)}`,
      camera: getComputedStyle(scroller).transform,
      part: document.querySelector('[data-attack-cutin~="attacker"]')?.getAttribute('data-attack-cutin') ?? '',
      hit: !!document.querySelector('.playback-fx'),
      line: lineOnCard(),
    })
    requestAnimationFrame(tick)
  }
  tick()
}

async function watchAttack(c, act) {
  const p = c.page('roland')
  await c.sleep(1200)
  await p.evaluate(() => {
    const s = document.querySelector('.location-cards-scroller')
    s.scrollTo({ left: s.scrollWidth, top: s.scrollHeight, behavior: 'instant' })
  })
  await c.sleep(300)
  await p.evaluate(probe)
  await act(p)
  await c.until('the cut-in over', () => p.evaluate(() => window.__camera.some((f) => f.hit) && !window.__camera.at(-1).part), 15000)
  await c.sleep(700)
  const frames = await p.evaluate(() => window.__camera)
  const strike = frames.filter((f) => /lunge|recoil|strike/.test(f.part))
  const places = new Set(strike.map((f) => `${f.scroll} ${f.camera}`))
  if (strike.length === 0 || !strike.some((f) => f.hit)) throw new Error(`no strike seen in ${frames.length} frames`)
  if (places.size !== 1) throw new Error(`the map moved during the strike: ${[...places].slice(0, 4).join(' → ')}`)
  if (frames.at(-1).scroll !== strike[0].scroll) throw new Error(`the map jumped as the cut-in ended: ${strike[0].scroll} → ${frames.at(-1).scroll}`)
  const lines = frames.map((f) => f.line).filter(Boolean)
  if (lines.length < frames.length) throw new Error(`a line seen in ${lines.length} of ${frames.length} frames`)
  const spread = [0, 1].map((i) => Math.max(...lines.map((l) => l[i])) - Math.min(...lines.map((l) => l[i])))
  if (Math.max(...spread) > 0.02) throw new Error(`the connection line left its card by ${Math.max(...spread).toFixed(2)} of its width`)
  return `${strike.length} strike frames, the map still, the line on its card (${Math.max(...spread).toFixed(3)})`
}

export const steps = [
  {
    name: 'An investigator strikes once the camera is there; the map keeps its place after',
    run: (c) => watchAttack(c, () => c.engine.raw({
      tag: 'DamageMessage',
      contents: {
        tag: 'DealDamage_',
        contents: [{ tag: 'EnemyTarget', contents: enemyId }, {
          damageAssignmentSource: { tag: 'InvestigatorSource', contents: 'c01001' }, damageAssignmentAmount: 1,
          damageAssignmentDamageEffect: 'AttackDamageEffect', damageAssignmentDirect: false, damageAssignmentDelayed: false,
        }],
      },
    })),
  },
  {
    name: 'An enemy strikes from its wind-up with the camera held',
    run: (c) => watchAttack(c, async (p) => {
      await c.answer('roland', '[data-dock-category="resource"]')
      const row = p.locator('.target-prompt-bar .wide-tile, .target-prompt-stage .wide-tile', { hasText: '구울 사제' }).first()
      await row.waitFor({ timeout: 4000 })
      await row.click()
    }),
  },
]
