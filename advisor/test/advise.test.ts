import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { MockLanguageModelV4 } from 'ai/test'
import { arkhamDbCardSource } from '../../frontend/src/arkham/deckUpgrade/arkhamDbSource'
import { advise, type AdviseRequest } from '../src/advise'
import { resolveModel } from '../src/models'

// Run from advisor/ (npm test); the bundle lives in dist/, so resolve from the working directory.
const publicFile = (name: string) => JSON.parse(readFileSync(join(process.cwd(), '..', 'frontend', 'public', name), 'utf8'))
const cards = publicFile('cards_en.json')
const source = arkhamDbCardSource(cards, publicFile('taboos.json'))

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
  candidates: cards.map((c: { code: string }) => c.code),
}

const swap = (out: string, inn: string, alternatives: { out: string; note: string; reason: string }[] = []) =>
  ({ group: 'core', in: inn, out, reason: 'r', how: 'h', alternatives })

/* A model that answers each call with the next canned answer. */
function scripted(answers: unknown[]) {
  let call = 0
  const model = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text', text: JSON.stringify(answers[Math.min(call++, answers.length - 1)]) }],
      finishReason: { unified: 'stop', raw: undefined },
      usage: { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } },
      warnings: [],
    }),
  })
  return { model, calls: () => call }
}

const deps = (model: MockLanguageModelV4) => ({ model, modelName: 'mock', source, name: () => undefined })

test('a rejected swap is asked again and its replacement kept', async () => {
  const { model, calls } = scripted([
    { swaps: [swap('01088', '01026'), swap('01006', '01027')] }, // Emergency Cache -> Extra Ammunition; the signature can't go
    { swaps: [swap('01023', '01027')] }, // Dodge -> Police Badge
  ])
  const result = await advise(request, deps(model))
  assert.deepEqual(result.swaps.map((s) => `${s.out}>${s.in}`), ['01088>01026', '01023>01027'])
  assert.equal(result.calls, 2)
  assert.equal(calls(), 2)
  assert.deepEqual(result.dropped, [])
})

test('a swap still wrong after two retries is dropped', async () => {
  const { model } = scripted([
    { swaps: [swap('01088', '01026'), swap('01006', '01027')] },
    { swaps: [swap('01006', '01027')] },
    { swaps: [swap('01006', '01027')] },
  ])
  const result = await advise(request, deps(model))
  assert.deepEqual(result.swaps.map((s) => `${s.out}>${s.in}`), ['01088>01026'])
  assert.equal(result.calls, 3)
  assert.equal(result.dropped.length, 1)
  assert.match(result.dropped[0].why, /cannot be removed/)
})

test('swaps over budget, same-name upgrades and spent copies are rejected; bad alternatives are dropped', async () => {
  const { model } = scripted([{
    swaps: [
      swap('01088', '01026', [{ out: '01037', note: 'n', reason: 'r' }, { out: '01007', note: 'weakness', reason: 'r' }]),
      swap('01018', '01028'), // Beat Cop 0 -> 2: listed by the browser itself
      swap('01016', '01029'), // Shotgun costs 4: fits
      swap('01088', '01027'),
      swap('01088', '01094'), // third Emergency Cache: the deck has two
      swap('01017', '02301'), // Lightning Gun costs 5
    ],
  }])
  const result = await advise(request, { ...deps(model), maxCalls: 1 })
  assert.deepEqual(result.swaps.map((s) => `${s.out}>${s.in}`), ['01088>01026', '01016>01029', '01088>01027'])
  assert.deepEqual(result.swaps[0].alternatives.map((a) => a.out), ['01037'])
  assert.deepEqual(result.dropped.map((d) => d.in), ['01028', '01094', '02301'])
  assert.match(result.dropped[0].why, /higher level/)
  assert.match(result.dropped[1].why, /only 2 copies/)
  assert.match(result.dropped[2].why, /costs 5 XP/)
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

test('the login token is checked as the backend signs it', async () => {
  const { createHmac } = await import('node:crypto')
  const { userFromAuthorization } = await import('../src/auth')
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  // As Auth/JWT.hs: HS256 over the secret's bytes, { iss, iat, jwt: user id }.
  const sign = (claims: unknown, secret = 's3cret', header: unknown = { alg: 'HS256' }) => {
    const body = `${b64(header)}.${b64(claims)}`
    return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
  }
  const token = sign({ iss: 'arkham', iat: 1765600000, jwt: 42 })
  assert.equal(userFromAuthorization(`Token ${token}`, 's3cret'), '42')
  assert.equal(userFromAuthorization(`token  ${token}`, 's3cret'), '42')
  assert.equal(userFromAuthorization(`Bearer ${token}`, 's3cret'), null)
  assert.equal(userFromAuthorization(undefined, 's3cret'), null)
  assert.equal(userFromAuthorization(`Token ${token}`, 'other'), null)
  const [h, , sig] = token.split('.')
  assert.equal(userFromAuthorization(`Token ${h}.${b64({ iss: 'arkham', jwt: 1 })}.${sig}`, 's3cret'), null)
  assert.equal(userFromAuthorization(`Token ${sign({ jwt: 42 }, 's3cret', { alg: 'none' })}`, 's3cret'), null)
  assert.equal(userFromAuthorization(`Token ${sign({ jwt: 42, exp: 1 })}`, 's3cret'), null)
  assert.equal(userFromAuthorization('Token not.a.jwt', 's3cret'), null)
})
