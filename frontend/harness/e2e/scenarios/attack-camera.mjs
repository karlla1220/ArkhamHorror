// An attack far off the map's view: the map scrolls there, the camera zooms in, and only then is
// anything struck. Nothing of the map moves while the attacker strikes (an enemy's strike, on from
// its held wind-up, once re-aimed the camera and the hit landed in the middle of that move), and the
// map stands where it was once the cut-in is over (its drag margins were once wiped with the camera).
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
  const tick = () => {
    frames.push({
      scroll: `${Math.round(scroller.scrollLeft)},${Math.round(scroller.scrollTop)}`,
      camera: getComputedStyle(scroller).transform,
      part: document.querySelector('[data-attack-cutin~="attacker"]')?.getAttribute('data-attack-cutin') ?? '',
      hit: !!document.querySelector('.playback-fx'),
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
  return `${strike.length} strike frames, the map still`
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
