// Probe: the window a skill card's "if successful" opens while the test's results are
// still on the game (skillTestResults is set from the results until SkillTestEnded).
// Roland investigates, commits Eureka! (03231: on success, search the top 3 of your deck),
// a forced +1 passes it; what his window shows for the search, and its title.
import { id, surface, investigate, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const EUREKA = { id: id(51), code: '03231' }

export async function setup({ engine, debug }) {
  await engine.raw(debug.createCard(EUREKA.id, EUREKA.code))
  await engine.raw(debug.toHand(EUREKA.id, 'c01001'))
  await engine.raw(debug.forceTokens(['PlusOne']))
}

const eurekaTile = (p) => p.locator(`.skill-test-focus-wrapper .st-commit-hand-list .hybrid-card:has(img[src*="${EUREKA.code}"])`).first()

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: 'Roland investigates and commits Eureka!',
    run: async (c) => {
      await investigate(c, 'roland')
      await c.until('the test screen', async () => surface(await c.read('roland'), 'skillTest') || 'no test screen')
      await answerCard(c, 'roland', eurekaTile)
    },
  },
  {
    name: 'Roland starts the test → success',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('the success stamp', async () => (await c.read('roland')).testResult === 'success' || 'no stamp')
    },
  },
  {
    name: 'Roland applies the results → what asks him next, and the title of that window',
    shot: 'after-apply',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.sleep(4000)
      const g = await c.engine.get()
      const page = c.page('roland')
      const titles = await page.evaluate(() => [...document.querySelectorAll('.draggable .header-title, .fs .fs-title')].map((e) => e.textContent.trim()))
      return `skillTest ${g.skillTest ? 'open' : 'gone'}, skillTestResults ${g.skillTestResults ? 'set' : 'null'}, question ${JSON.stringify(Object.values(g.question ?? {})[0]?.tag)}, window titles ${JSON.stringify(titles)}, modals ${JSON.stringify(await c.page('roland').evaluate(() => document.querySelectorAll('.draggable').length))}`
    },
  },
  {
    name: 'Roland picks 유레카! in the result order → the search window, and its title',
    shot: 'search',
    run: async (c) => {
      await c.answer('roland', (p) => p.locator('.fs button', { hasText: '유레카' }).first())
      await c.sleep(4000)
      const g = await c.engine.get()
      const titles = await c.page('roland').evaluate(() => [...document.querySelectorAll('.draggable .header-title, .fs .fs-title')].map((e) => e.textContent.trim()))
      return `question ${JSON.stringify(Object.values(g.question ?? {})[0]?.tag)}, skillTest ${g.skillTest ? 'open' : 'gone'}, skillTestResults ${g.skillTestResults ? 'set' : 'null'}, foundCards ${Object.keys(g.foundCards ?? {}).length}, titles ${JSON.stringify(titles)}`
    },
  },
]
