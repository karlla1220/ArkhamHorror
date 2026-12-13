import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import test from 'node:test'
import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { arkhamDbCardSource } from '../../frontend/src/arkham/deckUpgrade/arkhamDbSource'
import { createSession, xpSpent } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import { adviseStream, type AdviseDeps, type AdviseEvent, type AdviseRequest } from '../src/advise'
import { createHandler } from '../src/app'
import { userFromAuthorization } from '../src/auth'
import { resolveModel } from '../src/models'
import { candidateTable, cell, plainText, swapInXp, table, type RawCard } from '../src/prompt'

// Run from advisor/ (npm test); the bundle lives in dist/, so resolve from the working directory.
const publicFile = (name: string) => JSON.parse(readFileSync(join(process.cwd(), '..', 'frontend', 'public', name), 'utf8'))
const english: RawCard[] = publicFile('cards_en.json')
const byCode = new Map(english.map((c) => [c.code, c]))
const source = arkhamDbCardSource(english as never, publicFile('taboos.json'))
const cards = { card: (code: string) => byCode.get(code), name: () => undefined }

// Roland Banks' core-set deck, as in frontend/tests/deckUpgradeSwaps.test.mjs.
const ROLAND = {
  '01006': 1, '01007': 1, '01097': 1,
  '01016': 2, '01017': 2, '01018': 2, '01019': 2, '01020': 2, '01021': 2,
  '01030': 2, '01031': 2, '01033': 1, '01022': 2, '01023': 2, '01024': 2,
  '01037': 2, '01088': 2, '01025': 2, '01039': 1,
}

const request: AdviseRequest = {
  gameId: 'g', investigatorId: 'c01001', lang: 'en',
  investigator: { code: '01001', name: 'Roland Banks' },
  deck: { investigator_code: '01001', slots: ROLAND, meta: '{}' },
  xpAvailable: 4, preset: 'combat',
  team: [{ code: '01002' }, { code: '01005' }],
  campaign: { name: 'The Night of the Zealot', played: 'The Gathering', next: 'The Midnight Masks' },
  candidates: english.map((c) => c.code),
}

const swap = (out: string, inn: string, alternatives: { out: string; note: string; reason: string }[] = []) =>
  ({ group: 'core', in: inn, out, reason: 'r', how: 'h', alternatives })

const usage = { inputTokens: { total: 100, noCache: 20, cacheRead: 80, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: undefined } }

/* A model that streams each call's canned answer in a few pieces, as {"elements": [...]}. */
function scripted(answers: unknown[][]) {
  let call = 0
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const text = JSON.stringify({ elements: answers[Math.min(call++, answers.length - 1)] })
      const third = Math.ceil(text.length / 3)
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: 'text-start', id: 't' },
            ...[0, 1, 2].map((i) => ({ type: 'text-delta' as const, id: 't', delta: text.slice(i * third, (i + 1) * third) })),
            { type: 'text-end', id: 't' },
            { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
          ],
        }),
      }
    },
  })
  return { model, calls: () => call }
}

const deps = (model: MockLanguageModelV4, extra: Partial<AdviseDeps> = {}): AdviseDeps => ({ model, modelName: 'mock', source, cards, ...extra })
const collect = async (events: AsyncIterable<AdviseEvent>) => {
  const out: AdviseEvent[] = []
  for await (const e of events) out.push(e)
  return out
}
const pairs = (events: AdviseEvent[]) => events.flatMap((e) => (e.type === 'swap' ? [`${e.swap.out}>${e.swap.in}`] : []))

test('tables: a header row, pipes escaped, card markup in plain words', () => {
  assert.equal(table(['a', 'b'], [['x|y', 'line1\nline2'], ['', null]]), '| a | b |\n| --- | --- |\n| x\\|y | line1 / line2 |\n| - | - |')
  assert.equal(cell(' a | b '), 'a \\| b')
  assert.equal(plainText('[action] Spend 1 ammo: <b>Fight.</b> You get +1 [combat]. [[Ally]]. [free] [reaction] [elder_sign]'),
    'Action: Spend 1 ammo: Fight. You get +1 Combat. Ally. Free: Reaction: Elder Sign')
  assert.equal(plainText('[action]: Fight.'), 'Action: Fight.')
})

test('the candidate table charges what our calculator charges', () => {
  const session = createSession(request.deck, 4, source, ['01026', '01029', '01086', '01094'])
  const xp = swapInXp(session, session.pool)
  // Extra Ammunition (1), Shotgun (4), Knife (0 -> 1 XP), Bulletproof Vest (3), each in place of a level-0 deck card.
  assert.deepEqual(Object.fromEntries(xp), { '01026': 1, '01029': 4, '01086': 1, '01094': 3 })
  for (const [code, n] of xp) assert.equal(n, xpSpent(session, [{ out: '01088', in: code }]))
  const lines = candidateTable(['01029'], xp, cards).split('\n')
  assert.match(lines[1], /^\| code \| name \| English name \| level \| XP to swap in \| resource cost \|/)
  assert.match(lines[3], /^\| 01029 \| Shotgun \| Shotgun \| 4 \| 4 \| 5 \| guardian \| asset \| Hand x2 \|/)
})

test('a rejected swap is asked again; events arrive in order', async () => {
  const { model, calls } = scripted([
    [swap('01088', '01026'), swap('01006', '01027')], // Emergency Cache -> Extra Ammunition; the signature can't go
    [swap('01023', '01027')], // Dodge -> Police Badge
  ])
  const events = await collect(adviseStream(request, deps(model)))
  assert.deepEqual(events.map((e) => e.type), ['swap', 'retry', 'swap', 'done'])
  assert.deepEqual(pairs(events), ['01088>01026', '01023>01027'])
  assert.equal(calls(), 2)
  assert.deepEqual(events.at(-1), { type: 'done', model: 'mock', calls: 2, usage: { input: 200, output: 20, cacheRead: 160, cacheWrite: 0 } })
})

test('a swap still wrong after two retries is dropped', async () => {
  const { model } = scripted([[swap('01088', '01026'), swap('01006', '01027')], [swap('01006', '01027')], [swap('01006', '01027')]])
  const events = await collect(adviseStream(request, deps(model)))
  assert.deepEqual(events.map((e) => e.type), ['swap', 'retry', 'retry', 'dropped', 'done'])
  assert.match((events[3] as { why: string }).why, /cannot be removed/)
})

test('over budget, same-name upgrades and spent copies are rejected; bad alternatives are dropped', async () => {
  const { model } = scripted([[
    swap('01088', '01026', [{ out: '01037', note: 'n', reason: 'r' }, { out: '01007', note: 'weakness', reason: 'r' }]),
    swap('01018', '01028'), // Beat Cop 0 -> 2: listed by the browser itself
    swap('01016', '01029'), // Shotgun costs 4: fits
    swap('01088', '01027'),
    swap('01088', '01094'), // third Emergency Cache: the deck has two
    swap('01017', '02301'), // Lightning Gun costs 5
  ]])
  const events = await collect(adviseStream(request, deps(model, { maxCalls: 1 })))
  assert.deepEqual(pairs(events), ['01088>01026', '01016>01029', '01088>01027'])
  assert.deepEqual((events[0] as { swap: { alternatives: { out: string }[] } }).swap.alternatives.map((a) => a.out), ['01037'])
  const dropped = events.filter((e) => e.type === 'dropped') as { in: string; why: string }[]
  assert.deepEqual(dropped.map((d) => d.in), ['01028', '01094', '02301'])
  assert.match(dropped[0].why, /higher level/)
  assert.match(dropped[1].why, /only 2 copies/)
  assert.match(dropped[2].why, /costs 5 XP/)
})

test('the prompt puts the stable part first, behind a cache breakpoint', async () => {
  const { model } = scripted([[swap('01088', '01026')]])
  const prompts: { system: string; messages: unknown[] }[] = []
  await collect(adviseStream(request, deps(model, { dump: (p) => prompts.push(structuredClone(p)) })))
  const [first] = prompts[0].messages as { content: { text: string; providerOptions?: unknown }[] }[]
  assert.deepEqual(first.content[0].providerOptions, { anthropic: { cacheControl: { type: 'ephemeral' } } })
  assert.match(first.content[0].text, /^## Investigator: .*Roland Banks/)
  assert.match(first.content[0].text, /## Team \(other investigators\)[\s\S]*Daisy Walker[\s\S]*## Campaign[\s\S]*Next scenario: The Midnight Masks[\s\S]*## DECK[\s\S]*## CANDIDATES/)
  assert.match(first.content[1].text, /^XP AVAILABLE: 4\nDIRECTION: defeat enemies faster/)
  assert.match(prompts[0].system, /Do NOT write XP amounts or resource numbers/)
})

const sign = (claims: unknown, secret = 's3cret', header: unknown = { alg: 'HS256' }) => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const body = `${b64(header)}.${b64(claims)}`
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
}

test('the login token is checked as the backend signs it', () => {
  const token = sign({ iss: 'arkham', iat: 1765600000, jwt: 42 })
  assert.equal(userFromAuthorization(`Token ${token}`, 's3cret'), '42')
  assert.equal(userFromAuthorization(`token  ${token}`, 's3cret'), '42')
  assert.equal(userFromAuthorization(`Bearer ${token}`, 's3cret'), null)
  assert.equal(userFromAuthorization(undefined, 's3cret'), null)
  assert.equal(userFromAuthorization(`Token ${token}`, 'other'), null)
  const [h, , sig] = token.split('.')
  const b64 = Buffer.from(JSON.stringify({ iss: 'arkham', jwt: 1 })).toString('base64url')
  assert.equal(userFromAuthorization(`Token ${h}.${b64}.${sig}`, 's3cret'), null)
  assert.equal(userFromAuthorization(`Token ${sign({ jwt: 42 }, 's3cret', { alg: 'none' })}`, 's3cret'), null)
  assert.equal(userFromAuthorization(`Token ${sign({ jwt: 42, exp: 1 })}`, 's3cret'), null)
  assert.equal(userFromAuthorization('Token not.a.jwt', 's3cret'), null)
})

test('the HTTP side: statuses before the stream, NDJSON after, a repeated ask replayed', async (t) => {
  const { model, calls } = scripted([[swap('01088', '01026')]])
  const handler = createHandler({ modelName: 'mock', jwtSecret: 's3cret', maxRequests: 1, deps: () => deps(model) })
  const server = createServer((req, res) => void handler(req, res)).listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/advise`
  const post = (body: unknown, token = sign({ iss: 'arkham', jwt: 7 })) =>
    fetch(url, { method: 'POST', headers: { Authorization: `Token ${token}` }, body: JSON.stringify(body) })
  const lines = async (r: Response) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l))

  assert.equal((await post(request, sign({ jwt: 7 }, 'wrong'))).status, 401)
  assert.equal((await post({ ...request, xpAvailable: -1 })).status, 400)

  const first = await post(request)
  assert.equal(first.headers.get('content-type'), 'application/x-ndjson')
  const events = await lines(first)
  assert.deepEqual(events.map((e) => e.type), ['swap', 'done'])
  assert.equal(calls(), 1)

  // The same ask again: replayed from the cache, no model call, not counted (the limit is 1).
  const again = await lines(await post({ ...request, candidates: [...request.candidates].reverse() }))
  assert.deepEqual(again.slice(0, -1), events.slice(0, -1))
  assert.equal(again.at(-1).cached, true)
  assert.equal(calls(), 1)

  // A different ask in the same upgrade window is over the limit.
  assert.equal((await post({ ...request, preset: 'clues' })).status, 429)
})

test('ADVISOR_MODEL picks the provider and model', () => {
  const haiku = resolveModel('anthropic:claude-haiku-5-5', {}) as { provider: string; modelId: string }
  assert.equal(haiku.modelId, 'claude-haiku-5-5')
  assert.match(haiku.provider, /anthropic/)
  const gemini = resolveModel('google:gemini-4-hydrogen', {}) as { provider: string; modelId: string }
  assert.equal(gemini.modelId, 'gemini-4-hydrogen')
  assert.match(gemini.provider, /google/)
  assert.throws(() => resolveModel('claude-haiku-5-5', {}), /provider:model/)
  assert.throws(() => resolveModel('compatible:x', {}), /ADVISOR_BASE_URL/)
  assert.throws(() => resolveModel('nope:x', {}), /Unknown provider/)
})
