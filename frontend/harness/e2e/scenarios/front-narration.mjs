// The agenda and act fronts read aloud in the investigation phase (useFrontNarration):
// /tts answers empty audio, and what each window asked it to say is recorded.
import { surface, everyWindow } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

export async function setup({ engine, debug }) {
  for (const i of ['c01001', 'c01002', 'c01005']) await engine.raw(debug.investigatorTokens(i, 'Clue', 2))
}

const said = {}
const objective = (p) => p.locator('.reaction-stack-panel .wide-tile--tone-objective', { hasText: '갇히다' })
const count = (n, re) => said[n].filter((s) => re.test(s)).length

export const steps = [
  {
    name: 'after a reload, each window reads agenda 1 and act 1 fronts once',
    run: async (c) => {
      for (const n of c.names) {
        said[n] = []
        await c.page(n).route('**/tts', (r) => {
          said[n].push(JSON.parse(r.request().postData()).input)
          return r.fulfill({ status: 200, body: '' })
        })
        // The first load reads them too, once its card data is in, which can be after the board is up
        // and the counting above has begun: only what the reloaded page reads counts.
        // (The main frame: the music's player is a frame of its own.)
        c.page(n).on('framenavigated', (f) => { if (f === c.page(n).mainFrame()) said[n] = [] })
        await c.reloadSame(n)
      }
      await c.until('fronts read', async () => c.names.every((n) => count(n, /무슨 일이야/) === 1 && count(n, /서재에 갇힌 신세/) === 1) || JSON.stringify(said))
    },
  },
  {
    name: 'act advances → act 2 front (장벽) read after its back, agenda not again',
    run: async (c) => {
      await c.answer('daisy', objective)
      await everyWindow(c, 'the act spotlight', (s) => surface(s, 'agendaAct'), 30000)
      await c.answer('roland', '.aas-backdrop .aas-resolve-btn')
      await c.until('act 2 front read', async () => c.names.every((n) => count(n, /빛나는 장벽이/) === 1) || JSON.stringify(Object.fromEntries(c.names.map((n) => [n, said[n].slice(-4)]))), 40000)
      const again = c.names.filter((n) => count(n, /무슨 일이야/) !== 1)
      if (again.length) throw new Error(`agenda read again in ${again}`)
    },
  },
]
