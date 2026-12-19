import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { join } from 'node:path'
import test from 'node:test'
import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { arkhamDbCardSource } from '../../frontend/src/arkham/deckUpgrade/arkhamDbSource'
import { createSession, xpSpent } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import { adviseStream, answerSchema, thinkingOptions, type AdviseDeps, type AdviseEvent, type AdviseRequest } from '../src/advise'
import { createHandler } from '../src/app'
import { openAnswerCache } from '../src/cache'
import { userFromAuthorization } from '../src/auth'
import { resolveModel } from '../src/models'
import { nameEnding, placeholderBag, substituteNames } from '../src/names'
import { candidateTable, cell, gist, plainText, shownCandidates, swapInXp, table, type RawCard } from '../src/prompt'
import { createTranslator, loadTranslatePrompts } from '../src/translate'

// Run from advisor/ (npm test); the bundle lives in dist/, so resolve from the working directory.
const publicFile = (name: string) => JSON.parse(readFileSync(join(process.cwd(), '..', 'frontend', 'public', name), 'utf8'))
const english: RawCard[] = publicFile('cards_en.json')
const byCode = new Map(english.map((c) => [c.code, c]))
const source = arkhamDbCardSource(english as never, publicFile('taboos.json'))
const korean = new Map<string, string>(publicFile('cards_ko.json').map((c: { code: string; name: string }) => [c.code, c.name]))
const cards = { card: (code: string) => byCode.get(code), name: (code: string) => byCode.get(code)?.name }
const koCards = { card: (code: string) => byCode.get(code), name: (code: string) => korean.get(code) }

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
  xpAvailable: 4,
  team: [{ code: '01002' }, { code: '01005' }],
  campaign: { name: 'The Night of the Zealot', played: 'The Gathering', next: 'The Midnight Masks' },
  candidates: english.map((c) => c.code),
}

type Swap = { out: string | null; in: string; reason: string; how: string; alternatives: { out: string; note: string }[] }
const swap = (out: string, inn: string, alternatives: { out: string; note: string }[] = []): Swap =>
  ({ in: inn, out, reason: 'r', how: 'h', alternatives })

const usage = { inputTokens: { total: 100, noCache: 20, cacheRead: 80, cacheWrite: 0 }, outputTokens: { total: 10, text: 7, reasoning: 3 } }

/* A model that streams each call's canned answer in a few pieces, as {"picks": [...], "details": [...]}. */
function scripted(answers: Swap[][]) {
  let call = 0
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const swaps = answers[Math.min(call++, answers.length - 1)]
      const text = JSON.stringify({
        picks: swaps.map((s) => ({ out: s.out, in: s.in })),
        details: swaps.map((s) => ({ reason: s.reason, how: s.how, alternatives: s.alternatives })),
      })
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
const pairs = (events: AdviseEvent[]) => events.flatMap((e) => (e.type === 'pick' ? [`${e.out}>${e.in}`] : []))
const types = (events: AdviseEvent[]) => events.map((e) => e.type)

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
  // Compact: no resource cost or soak, text cut to its opening.
  assert.match(lines[1], /^\| code \| name \| level \| XP to swap in \| class \| type \| slot \| traits \| skill icons \| text \|$/)
  assert.equal(lines[3], '| 01029 | Shotgun | 4 | 4 | guardian | asset | Hand x2 | Item. Weapon. Firearm. | C2 | Uses (2 ammo). / Action: Spend 1 ammo: Fight. You get +3 Combat for this attack. |')
  // Keywords alone say nothing: sentences are taken until they do.
  assert.equal(gist('Fast. Play when an enemy attacks.'), 'Fast. Play when an enemy attacks.')
  assert.equal(gist(`Fast. ${'a'.repeat(60)}. And more.`), `Fast. ${'a'.repeat(60)}.`)
  assert.equal(gist(`${'a'.repeat(200)}.`).length, 160)
})

test('a Permanent is offered, priced and taken with no card out', async () => {
  // Charisma (3, limit 2), Versatile (2, +5 deck size), a third Emergency Cache, Guts.
  const session = createSession(request.deck, 4, source, ['02158', '06167', '01088', '01089'])
  const shown = shownCandidates(session)
  assert.deepEqual(shown.codes, ['02158', '01089'])
  assert.equal(shown.xp.get('02158'), 3)
  assert.match(candidateTable(['02158'], shown.xp, cards), /\| Permanent\. \/ You have 1 additional ally slot\. \|/)
  // One more copy of a card the deck has is a candidate while the rules allow it.
  const one = createSession({ ...request.deck, slots: { ...ROLAND, '02158': 1 } }, 4, source, ['02158', '01039'])
  assert.deepEqual(shownCandidates(one).codes, ['02158', '01039'])

  const asked = scripted([[
    { ...swap('01088', '02158', [{ out: '01037', note: 'n' }]), out: null },
    swap('01088', '02158'), // a card named for it all the same: the same pick again
    { ...swap('01088', '01026'), out: null }, // not a Permanent
  ]])
  const events = await collect(adviseStream(request, deps(asked.model, { maxCalls: 1 })))
  assert.deepEqual(pairs(events), ['null>02158'])
  assert.deepEqual((events.find((e) => e.type === 'detail') as { alternatives: unknown[] }).alternatives, [])
  assert.deepEqual(events.flatMap((e) => (e.type === 'dropped' ? [e.why.slice(0, 22)] : [])), ['this exact swap was al', '01026 is not a Permane'])
})

test('a rejected swap is asked again; events arrive in order', async () => {
  const { model, calls } = scripted([
    [swap('01088', '01026'), swap('01006', '01027')], // Emergency Cache -> Extra Ammunition; the signature can't go
    [swap('01023', '01027')], // Dodge -> Police Badge
  ])
  const events = await collect(adviseStream(request, deps(model)))
  // Each pick as soon as it is checked, its text after; the rejected one is asked again.
  assert.deepEqual(types(events), ['pick', 'detail', 'retry', 'pick', 'detail', 'done'])
  assert.deepEqual(pairs(events), ['01088>01026', '01023>01027'])
  assert.deepEqual(events.filter((e) => e.type === 'detail').map((e) => (e as { id: number }).id), [0, 1])
  assert.equal(calls(), 2)
  assert.deepEqual(events.at(-1), {
    type: 'done', model: 'mock', calls: 2,
    usage: { advise: { input: 200, output: 20, reasoning: 6, cacheRead: 160, cacheWrite: 0 }, translate: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 } },
  })
})

test('a swap still wrong after two retries is dropped', async () => {
  const { model } = scripted([[swap('01088', '01026'), swap('01006', '01027')], [swap('01006', '01027')], [swap('01006', '01027')]])
  const events = await collect(adviseStream(request, deps(model)))
  assert.deepEqual(types(events), ['pick', 'detail', 'retry', 'retry', 'dropped', 'done'])
  assert.match((events[4] as { why: string }).why, /cannot be removed/)
})

test('over budget, same-name upgrades and spent copies are rejected; bad alternatives are dropped', async () => {
  const { model } = scripted([[
    swap('01088', '01026', [{ out: '01037', note: 'n' }, { out: '01007', note: 'weakness' }]),
    swap('01018', '01028'), // Beat Cop 0 -> 2: listed by the browser itself
    swap('01016', '01029'), // Shotgun costs 4: fits
    swap('01088', '01027'),
    swap('01088', '01094'), // third Emergency Cache: the deck has two
    swap('01017', '02301'), // Lightning Gun costs 5
  ]])
  const events = await collect(adviseStream(request, deps(model, { maxCalls: 1 })))
  assert.deepEqual(pairs(events), ['01088>01026', '01016>01029', '01088>01027'])
  const detail = events.find((e) => e.type === 'detail' && e.id === 0) as { alternatives: { out: string }[] }
  assert.deepEqual(detail.alternatives.map((a) => a.out), ['01037'])
  const dropped = events.filter((e) => e.type === 'dropped') as { in: string; why: string }[]
  assert.deepEqual(dropped.map((d) => d.in), ['01028', '01094', '02301'])
  assert.match(dropped[0].why, /same card at different levels/)
  assert.match(dropped[1].why, /only 2 copies/)
  assert.match(dropped[2].why, /costs 5 XP/)
})

test('the answer schema limits codes to this deck and these candidates', () => {
  const schema = answerSchema(['01088', '01023'], ['01026', '01027'])
  const ok = { picks: [{ out: '01088', in: '01026' }], details: [{ reason: 'r', how: 'h', alternatives: [{ out: '01023', note: 'n' }] }] }
  assert.ok(schema.safeParse(ok).success)
  assert.ok(schema.safeParse({ ...ok, picks: [{ out: null, in: '01026' }] }).success) // a Permanent
  assert.ok(!schema.safeParse({ ...ok, picks: [{ out: '01006', in: '01026' }] }).success) // the signature is not removable
  assert.ok(!schema.safeParse({ ...ok, picks: [{ out: '01088', in: '02301' }] }).success) // not a shown candidate
  assert.ok(!schema.safeParse({ ...ok, picks: [] }).success)
  assert.ok(!schema.safeParse({ ...ok, details: [{ reason: 'r', how: 'h', alternatives: [{ out: '01088', note: 'a', reason: 'no' }, { out: '01023', note: 'b' }, { out: '01023', note: 'c' }] }] }).success)
})

test('ADVISOR_THINKING maps to each provider, on the advice call only', async () => {
  assert.equal(thinkingOptions(undefined), undefined)
  assert.deepEqual(thinkingOptions('medium'), { google: { thinkingConfig: { thinkingLevel: 'medium' } }, anthropic: { effort: 'medium' } })
  const seen: unknown[] = []
  const { model } = scripted([[swap('01088', '01026')]])
  const original = model.doStream.bind(model)
  model.doStream = async (options) => { seen.push(options.providerOptions); return original(options) }
  await collect(adviseStream(request, deps(model, { thinking: 'high' })))
  assert.deepEqual(seen, [{ google: { thinkingConfig: { thinkingLevel: 'high' } }, anthropic: { effort: 'high' } }])
})

test('the prompt puts the stable part first, behind a cache breakpoint', async () => {
  const { model } = scripted([[swap('01088', '01026')]])
  const prompts: { system: string; messages: unknown[] }[] = []
  await collect(adviseStream(request, deps(model, { dump: (p) => prompts.push(structuredClone(p)) })))
  const [first] = prompts[0].messages as { content: { text: string; providerOptions?: unknown }[] }[]
  assert.deepEqual(first.content[0].providerOptions, { anthropic: { cacheControl: { type: 'ephemeral' } } })
  assert.match(first.content[0].text, /^## Investigator: Roland Banks \(01001\)/)
  assert.doesNotMatch(first.content[0].text, /[가-힣]/)
  assert.match(first.content[0].text, /## Team \(other investigators\)[\s\S]*Daisy Walker[\s\S]*## Campaign[\s\S]*Next scenario: The Midnight Masks[\s\S]*## DECK[\s\S]*## CANDIDATES/)
  assert.match(first.content[1].text, /^XP AVAILABLE: 4\nDIRECTION: decide it yourself from this investigator's role in the team/)
  assert.match(prompts[0].system, /Do NOT write XP amounts or resource numbers/)
  assert.match(prompts[0].system, /Refer to every card ONLY as a placeholder/)
})

test('a swap naming a card outside the tables is asked again', async () => {
  const bad = { ...swap('01088', '01026'), reason: '[[01088]] is weak; [[99999]] says so.' }
  const { model } = scripted([[bad], [{ ...swap('01088', '01026'), reason: '[[01088]] runs dry; [[01026]] refills [[01016]].' }]])
  const events = await collect(adviseStream(request, deps(model)))
  // The pick went out before its text broke the rule: it is taken back by id.
  assert.deepEqual(types(events), ['pick', 'dropped', 'retry', 'pick', 'detail', 'done'])
  assert.equal((events[1] as { id: number }).id, 0)
})

test('a swap writing a card by its English name instead of its placeholder is asked again', async () => {
  const bad = { ...swap('01088', '01026'), reason: '[[01088]] is weak; Extra Ammunition refills [[01016]].' }
  const { model } = scripted([[bad], [{ ...swap('01088', '01026'), reason: '[[01088]] runs dry; [[01026]] refills [[01016]].' }]])
  const events = await collect(adviseStream(request, deps(model)))
  assert.deepEqual(types(events), ['pick', 'dropped', 'retry', 'pick', 'detail', 'done'])
})

test('names replace placeholders; the Korean particle after a name fits its ending', () => {
  const ko = (code: string) => korean.get(code)
  // Both forms written: in parentheses before or after; one form stays, fitted to the name.
  assert.equal(substituteNames('[[01029]](은)는 [[01027]]은(는) [[01018]](으)로 [[01029]]는(는)', ko, 'ko'), '산탄총은 경찰 배지는 순찰 경찰로 산탄총은')
  // Parentheses that are not a particle stay.
  assert.equal(substituteNames('[[01029]](레벨 4)를', ko, 'ko'), '산탄총(레벨 4)를')
  // 산탄총 ends in a final consonant, 경찰 배지 in none, 순찰 경찰 in ㄹ.
  assert.equal(substituteNames('[[01029]]를 쓰고 [[01027]]은 버려요. [[01018]]으로 막고 [[01029]]와 함께.', ko, 'ko'),
    '산탄총을 쓰고 경찰 배지는 버려요. 순찰 경찰로 막고 산탄총과 함께.')
  assert.equal(substituteNames('[[01027]]이에요. [[01029]]예요. [[01027]]이 좋아요. [[01027]]이라서', ko, 'ko'),
    '경찰 배지예요. 산탄총이에요. 경찰 배지가 좋아요. 경찰 배지이라서')
  assert.equal(substituteNames('[[99999]]를 빼요', ko, 'ko'), '[[99999]]를 빼요')
  assert.equal(substituteNames('Play [[01029]] early.', (c) => byCode.get(c)?.name, 'en'), 'Play Shotgun early.')
  assert.equal(nameEnding('증거!'), 'none')
  assert.equal(nameEnding('“기막힌 아이디어가 있어!”'), 'none')
  assert.equal(nameEnding('순찰 경찰'), 'rieul')
  assert.equal(nameEnding('Mk 3'), 'other') // 삼
  assert.equal(nameEnding('Lightning Gun'), 'unknown')
  assert.equal(substituteNames('[[x]]을 써요', () => 'Lightning Gun', 'ko'), 'Lightning Gun을 써요')
  assert.equal(placeholderBag('[[2]] [[1]] [[2]]'), '1,2,2')
})

/* A translate model answering each call with `answer(items)`. */
function translateModel(answer: (items: { id: string; text: string }[]) => { id: string; text: string }[]) {
  let call = 0
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      call += 1
      const prompt = JSON.stringify(options.prompt)
      const items = JSON.parse(JSON.parse(`"${/(\[\\n[\s\S]*?\\n\])/.exec(prompt)?.[1] ?? '[]'}"`))
      return {
        content: [{ type: 'text', text: JSON.stringify({ items: answer(items) }) }],
        finishReason: { unified: 'stop', raw: undefined },
        usage: { inputTokens: { total: 50, noCache: 50, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 5, text: 5, reasoning: undefined } },
        warnings: [],
      }
    },
  })
  return { model, calls: () => call }
}

const prompts = loadTranslatePrompts(join(process.cwd(), 'prompts'), 'ko')

test('translation keeps the placeholders, or retries once and falls back to English', async () => {
  assert.match(prompts.system, /조사자/)
  assert.doesNotMatch(prompts.system, /<!--/)
  const items = [{ id: 'a', text: '[[01029]] hits hard.' }, { id: 'b', text: 'Keep [[01018]] and [[01018]].' }]

  const good = translateModel((xs) => xs.map((x) => ({ id: x.id, text: `번역 ${x.text}` })))
  assert.deepEqual(await createTranslator(good.model, prompts).translate(items), items.map((x) => ({ id: x.id, text: `번역 ${x.text}` })))
  assert.equal(good.calls(), 1)

  // "b" loses a placeholder on the first try only: retried alone and kept.
  let first = true
  const flaky = translateModel((xs) => {
    const out = xs.map((x) => ({ id: x.id, text: x.id === 'b' && first ? '하나만 [[01018]]' : `번역 ${x.text}` }))
    first = false
    return out
  })
  const t = createTranslator(flaky.model, prompts)
  assert.deepEqual((await t.translate(items)).map((x) => x.text), ['번역 [[01029]] hits hard.', '번역 Keep [[01018]] and [[01018]].'])
  assert.equal(flaky.calls(), 2)
  assert.deepEqual(t.usage, { input: 100, output: 10, reasoning: 0, cacheRead: 0, cacheWrite: 0 })

  // A card named again (for "it") is kept; a card that was not in the original is not.
  const again = translateModel((xs) => xs.map((x) => ({ id: x.id, text: x.id === 'a' ? '[[01029]]는 세요. [[01029]]를 쓰세요.' : `번역 ${x.text}` })))
  assert.equal((await createTranslator(again.model, prompts).translate(items))[0].text, '[[01029]]는 세요. [[01029]]를 쓰세요.')
  const extra = translateModel((xs) => xs.map((x) => ({ id: x.id, text: x.id === 'a' ? '[[01029]]와 [[01016]]' : `번역 ${x.text}` })))
  assert.equal((await createTranslator(extra.model, prompts).translate(items))[0].text, items[0].text)

  // A number written as a word may come back as a digit; a number of the original may not go missing.
  const numbers = [{ id: 'n', text: 'Gain three resources, then 2 more.' }]
  const digitAdded = translateModel((xs) => xs.map((x) => ({ id: x.id, text: '자원 3개를 얻고, 2개를 더 얻어요.' })))
  assert.equal((await createTranslator(digitAdded.model, prompts).translate(numbers))[0].text, '자원 3개를 얻고, 2개를 더 얻어요.')
  const digitLost = translateModel((xs) => xs.map((x) => ({ id: x.id, text: '자원을 얻어요.' })))
  assert.equal((await createTranslator(digitLost.model, prompts).translate(numbers))[0].text, numbers[0].text)

  // Always dropping placeholders: English after one retry.
  const broken = translateModel((xs) => xs.map((x) => ({ id: x.id, text: '카드 이름 없음' })))
  assert.deepEqual(await createTranslator(broken.model, prompts).translate(items), items)
  assert.equal(broken.calls(), 2)
})

test('in Korean each swap arrives translated and named; usage counts both steps', async () => {
  const { model } = scripted([[{ ...swap('01088', '01026'), reason: '[[01088]] runs dry; [[01026]] refills [[01016]].', how: 'Play [[01026]] late.' }]])
  const tr = translateModel((xs) => xs.map((x) => ({ id: x.id, text: x.id === 'reason' ? '[[01088]]는 금방 떨어지고 [[01026]]를 쓰면 [[01016]]이 다시 차요.' : `${x.text}` })))
  const events = await collect(adviseStream({ ...request, lang: 'ko' }, { ...deps(model), cards: koCards, translator: createTranslator(tr.model, prompts) }))
  assert.deepEqual(types(events), ['pick', 'detail', 'done'])
  const s = events[1] as { reason: string; how: string; raw: { reason: string } }
  assert.equal(s.reason, '비상 물자는 금방 떨어지고 추가 장전을 쓰면 45구경 자동 권총이 다시 차요.')
  assert.equal(s.how, 'Play 추가 장전 late.')
  assert.equal(s.raw.reason, '[[01088]] runs dry; [[01026]] refills [[01016]].')
  assert.deepEqual((events[2] as { usage: { translate: unknown } }).usage.translate, { input: 50, output: 5, reasoning: 0, cacheRead: 0, cacheWrite: 0 })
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
  assert.deepEqual(types(events), ['pick', 'detail', 'done'])
  assert.equal(calls(), 1)

  // The same ask again: replayed from the cache, no model call, not counted (the limit is 1).
  const again = await lines(await post({ ...request, candidates: [...request.candidates].reverse() }))
  assert.deepEqual(again.slice(0, -1), events.slice(0, -1))
  assert.equal(again.at(-1).cached, true)
  assert.equal(calls(), 1)

  // A different ask in the same upgrade window is over the limit.
  assert.equal((await post({ ...request, guide: 'another guide' })).status, 429)
})

test('ADVISOR_MODEL picks the provider and model', () => {
  const haiku = resolveModel('anthropic:claude-haiku-5-5', {}) as { provider: string; modelId: string }
  assert.equal(haiku.modelId, 'claude-haiku-5-5')
  assert.match(haiku.provider, /anthropic/)
  const gemini = resolveModel('google:gemini-4-hydrogen', {}) as { provider: string; modelId: string }
  assert.equal(gemini.modelId, 'gemini-4-hydrogen')
  assert.match(gemini.provider, /google/)
  // The model id after the first colon keeps its own slashes and colons (OpenRouter's :free, :tee).
  const gemma = resolveModel('openrouter:google/gemma-4-26b-a4b-it', {}) as { provider: string; modelId: string }
  assert.equal(gemma.modelId, 'google/gemma-4-26b-a4b-it')
  assert.match(gemma.provider, /openrouter/)
  assert.throws(() => resolveModel('claude-haiku-5-5', {}), /provider:model/)
  assert.throws(() => resolveModel('compatible:x', {}), /ADVISOR_BASE_URL/)
  assert.throws(() => resolveModel('nope:x', {}), /Unknown provider/)
})

test('answers are kept in SQLite: across reopening, trimmed to the newest, expired after 30 days', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'advisor-cache-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'cache.sqlite')
  let clock = 1_000_000
  const now = () => clock
  const done = (n: number) => [{ type: 'pick', id: n, out: '01088', in: '01026' }, { type: 'done', model: 'm', calls: n, usage: { advise: {}, translate: {} } }] as never

  const first = openAnswerCache(path, { maxRows: 2, now })
  first.set('a', done(1))
  first.close()
  const again = openAnswerCache(path, { maxRows: 2, now })
  assert.deepEqual(again.get('a'), done(1))
  assert.equal(again.get('missing'), undefined)

  // Three rows with room for two: the oldest goes.
  clock += 1
  again.set('b', done(2))
  clock += 1
  again.set('c', done(3))
  assert.equal(again.get('a'), undefined)
  assert.deepEqual(again.get('c'), done(3))

  // Thirty days on, nothing is served.
  clock += 31 * 24 * 60 * 60 * 1000
  assert.equal(again.get('b'), undefined)
  again.close()
})

test('an answer that ended in an error is not stored', async (t) => {
  let calls = 0
  const failing = new MockLanguageModelV4({ doStream: async () => { calls += 1; throw new Error('provider down') } })
  const handler = createHandler({ modelName: 'mock', jwtSecret: 's3cret', maxRequests: 10, deps: () => deps(failing as never) })
  const server = createServer((req, res) => void handler(req, res)).listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/advise`
  const ask = async () => (await (await fetch(url, { method: 'POST', headers: { Authorization: `Token ${sign({ jwt: 7 })}` }, body: JSON.stringify(request) })).text()).trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual((await ask()).map((e) => e.type), ['error'])
  const before = calls
  assert.deepEqual((await ask()).map((e) => e.type), ['error'])
  // Asked the model again instead of replaying the failure.
  assert.ok(calls > before)
})

/* A model whose answer stops after the picks until `release()` (or fails then, with `fail`). */
function gated(opts: { fail?: boolean } = {}) {
  let calls = 0
  let release!: () => void
  const gate = new Promise<void>((r) => { release = r })
  const text = JSON.stringify({ picks: [{ out: '01088', in: '01026' }], details: [{ reason: '[[01088]] runs dry.', how: 'h', alternatives: [] }] })
  // Cut inside "details": the picks are complete there, so the pick goes out before the gate.
  const cut = text.indexOf('"details":[') + '"details":['.length
  const model = new MockLanguageModelV4({
    doStream: async () => {
      calls += 1
      if (opts.fail) {
        await gate
        throw new Error('provider down')
      }
      return {
        stream: new ReadableStream({
          async start(c) {
            c.enqueue({ type: 'text-start', id: 't' })
            c.enqueue({ type: 'text-delta', id: 't', delta: text.slice(0, cut) })
            await gate
            c.enqueue({ type: 'text-delta', id: 't', delta: text.slice(cut) })
            c.enqueue({ type: 'text-end', id: 't' })
            c.enqueue({ type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage })
            c.close()
          },
        }),
      }
    },
  })
  return { model, calls: () => calls, release }
}

/* An NDJSON response read line by line as it arrives. */
function lineReader(res: Response) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  return async function next(): Promise<Record<string, unknown> | null> {
    for (;;) {
      const nl = buffer.indexOf('\n')
      if (nl >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        return JSON.parse(line)
      }
      const { value, done } = await reader.read()
      if (done) return null
      buffer += value
    }
  }
}
const readRest = async (next: () => Promise<Record<string, unknown> | null>) => {
  const out: Record<string, unknown>[] = []
  for (let l = await next(); l; l = await next()) out.push(l)
  return out
}

async function serve(t: { after: (f: () => void) => void }, model: MockLanguageModelV4, maxRequests = 1): Promise<(body?: unknown, signal?: AbortSignal) => Promise<Response>> {
  const handler = createHandler({ modelName: 'mock', jwtSecret: 's3cret', maxRequests, deps: () => deps(model) })
  const server = createServer((req, res) => void handler(req, res)).listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/advise`
  return (body: unknown = request, signal?: AbortSignal) => fetch(url, { method: 'POST', headers: { Authorization: `Token ${sign({ jwt: 7 })}` }, body: JSON.stringify(body), signal })
}

test('the same ask while the first is still being answered joins it: one model call, every line, not counted', async (t) => {
  const { model, calls, release } = gated()
  const post = await serve(t, model, 1)
  const first = lineReader(await post())
  const firstPick = await first() // the pick is out; the details wait on the gate
  assert.equal(firstPick?.type, 'pick')

  const joinRes = await post() // the limit is 1: a second fresh ask would be 429
  assert.equal(joinRes.status, 200)
  const joiner = lineReader(joinRes)
  assert.deepEqual(await joiner(), firstPick) // what was produced so far, replayed

  release()
  const restFirst = await readRest(first)
  const restJoin = await readRest(joiner)
  assert.deepEqual(restFirst.map((l) => l.type), ['detail', 'done'])
  assert.deepEqual(restJoin.slice(0, -1), restFirst.slice(0, -1))
  assert.equal(restJoin.at(-1)?.joined, true)
  assert.equal(restFirst.at(-1)?.joined, undefined)
  assert.equal(calls(), 1)

  // Finished, it is in the cache: a third ask replays it without a model call.
  const third = await readRest(lineReader(await post()))
  assert.equal(third.at(-1)?.cached, true)
  assert.equal(calls(), 1)
})

test('a failure reaches the joiner too and is not cached', async (t) => {
  const { model, calls, release } = gated({ fail: true })
  const post = await serve(t, model, 5)
  const first = lineReader(await post())
  // Let the first request's flight start before the second asks.
  await new Promise((r) => setTimeout(r, 50))
  const joiner = lineReader(await post())
  release()
  const a = await readRest(first)
  const b = await readRest(joiner)
  assert.deepEqual(a.map((l) => l.type), ['error'])
  assert.deepEqual(b, a)
  const before = calls()
  assert.deepEqual((await readRest(lineReader(await post()))).map((l) => l.type), ['error'])
  assert.ok(calls() > before) // asked again, not replayed
})

test('a reader going away does not stop the answer: it finishes and is cached', async (t) => {
  const { model, calls, release } = gated()
  const post = await serve(t, model, 5)
  const controller = new AbortController()
  const next = lineReader(await post(request, controller.signal))
  await next()
  controller.abort()
  await new Promise((r) => setTimeout(r, 50))
  release()
  await new Promise((r) => setTimeout(r, 100))
  // The aborted ask's answer was finished and stored: replayed, no second model call.
  assert.equal((await readRest(lineReader(await post()))).at(-1)?.cached, true)
  assert.equal(calls(), 1)
})

test('a failing answer cache does not take the advisor down: the answer still arrives', async (t) => {
  const { model, calls } = scripted([[swap('01088', '01026')]])
  const broken = { get(): never { throw new Error('disk I/O error') }, set(): never { throw new Error('database or disk is full') }, close() {} }
  const handler = createHandler({ modelName: 'mock', jwtSecret: 's3cret', maxRequests: 5, cache: broken, deps: () => deps(model) })
  const server = createServer((req, res) => void handler(req, res)).listen(0)
  t.after(() => server.close())
  await new Promise((r) => server.once('listening', r))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/advise`
  const ask = async () => (await (await fetch(url, { method: 'POST', headers: { Authorization: `Token ${sign({ jwt: 7 })}` }, body: JSON.stringify(request), signal: AbortSignal.timeout(10_000) })).text()).trim().split('\n').map((l) => JSON.parse(l))
  // Nothing can be read or stored, so each ask is answered fresh, and the process lives on.
  assert.deepEqual((await ask()).map((l) => l.type), ['pick', 'detail', 'done'])
  assert.deepEqual((await ask()).map((l) => l.type), ['pick', 'detail', 'done'])
  assert.equal(calls(), 2)
})
