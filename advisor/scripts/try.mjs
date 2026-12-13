#!/usr/bin/env node
/* Ask a running advisor for one sample upgrade and print the stream.
 *
 *   JWT_SECRET=<the advisor's secret> node scripts/try.mjs [advisor url]
 *
 * The url defaults to ADVISOR_URL or http://127.0.0.1:8790. The sample is Roland
 * Banks with the core-set deck after The Gathering, 4 XP, direction "combat",
 * playing with Daisy Walker and Wendy Adams. To see the exact prompt, start the
 * advisor with ADVISOR_DUMP_PROMPT=<file> (or "-" for its stderr). */

import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const url = (process.argv[2] ?? process.env.ADVISOR_URL ?? 'http://127.0.0.1:8790').replace(/\/$/, '')
const secret = process.env.JWT_SECRET || 'arkhamhorrorlcgarkhamhorrorlcgarkhamhorrorlcg'

// A login token as the backend signs one (Auth/JWT.hs): HS256, { iss, iat, jwt: user id }.
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const unsigned = `${b64({ alg: 'HS256' })}.${b64({ iss: 'arkham', iat: Math.floor(Date.now() / 1000), jwt: 1 })}`
const token = `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`

const cards = JSON.parse(readFileSync(fileURLToPath(new URL('../../frontend/public/cards_en.json', import.meta.url)), 'utf8'))

// Roland Banks' core-set starter: his signature and weakness, a random basic weakness, 30 cards.
const slots = {
  '01006': 1, '01007': 1, '01097': 1,
  '01016': 2, '01017': 2, '01018': 2, '01019': 2, '01020': 2, '01021': 2,
  '01030': 2, '01031': 2, '01033': 1, '01022': 2, '01023': 2, '01024': 2,
  '01037': 2, '01088': 2, '01025': 2, '01039': 1,
}

// Guardian 0-4, Seeker 0-2 and Neutral 0-4 player cards from the core set and The Dunwich Legacy.
const PACKS = new Set(['core', 'dwl', 'tmm', 'tece', 'bota', 'uau', 'wda', 'litas'])
const MAX_LEVEL = { guardian: 4, seeker: 2, neutral: 4 }
// TRY_ALL_PACKS=1 sends every player card, as the app does; the advisor keeps what Roland may take.
const candidates = cards
  .filter((c) => (process.env.TRY_ALL_PACKS === '1' || PACKS.has(c.pack_code)) && ['asset', 'event', 'skill'].includes(c.type_code))
  .filter((c) => c.xp != null && !c.subtype_code && !c.restrictions && (process.env.TRY_ALL_PACKS === '1' || c.xp <= (MAX_LEVEL[c.faction_code] ?? -1)))
  .map((c) => c.code)

const body = {
  gameId: 'try',
  investigatorId: 'c01001',
  lang: process.env.TRY_LANG ?? 'ko',
  investigator: { code: '01001', name: 'Roland Banks' },
  deck: { investigator_code: '01001', slots, meta: '{}', taboo_id: null },
  xpAvailable: 4,
  preset: process.env.TRY_PRESET ?? 'combat',
  team: [{ code: '01002', name: 'Daisy Walker' }, { code: '01005', name: 'Wendy Adams' }],
  campaign: { name: 'The Night of the Zealot', played: 'The Gathering', next: 'The Midnight Masks' },
  candidates,
}

const start = Date.now()
const ms = () => `${String(Date.now() - start).padStart(6)}ms`
console.log(`${ms()} POST ${url}/advise (${candidates.length} candidates)`)
const res = await fetch(`${url}/advise`, { method: 'POST', headers: { Authorization: `Token ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })
console.log(`${ms()} HTTP ${res.status} ${res.headers.get('content-type')}`)
if (!res.ok) {
  console.log(await res.text())
  process.exit(1)
}

const decoder = new TextDecoder()
let buffer = ''
let usage
let firstPick
let lastDetail
const picks = new Map()
for await (const chunk of res.body) {
  buffer += decoder.decode(chunk, { stream: true })
  let nl
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl)
    buffer = buffer.slice(nl + 1)
    if (!line.trim()) continue
    const event = JSON.parse(line)
    if (event.type === 'pick') {
      firstPick ??= ms()
      picks.set(event.id, event)
      console.log(`${ms()} pick #${event.id} ${event.out} -> ${event.in}`)
    } else if (event.type === 'detail') {
      lastDetail = ms()
      // The model's English with [[code]] placeholders, then what the player reads.
      const pick = picks.get(event.id)
      const { raw } = event
      console.log(`${ms()} detail #${event.id} ${pick?.out} -> ${pick?.in}`)
      console.log(`         reason (raw):   ${raw.reason}`)
      console.log(`         reason (final): ${event.reason}`)
      console.log(`         how (raw):      ${raw.how}`)
      console.log(`         how (final):    ${event.how}`)
      event.alternatives.forEach((a, i) => {
        console.log(`         alt ${a.out} (raw):   ${raw.alternatives[i]?.note}`)
        console.log(`         alt ${a.out} (final): ${a.note}`)
      })
    } else {
      if (event.type === 'done') usage = event
      console.log(`${ms()} ${JSON.stringify(event)}`)
    }
  }
}
const tokens = (u) => `in ${u.input} (cache read ${u.cacheRead}, write ${u.cacheWrite}), out ${u.output} (reasoning ${u.reasoning ?? '?'})`
// ADVISOR_THINKING is the server's setting; compare runs by restarting it with another level.
console.log(`first pick at ${firstPick ?? '-'}, last detail at ${lastDetail ?? '-'}`)
if (usage) {
  console.log(`model ${usage.model}, ${usage.calls} call(s)${usage.cached ? ' (cached)' : ''}`)
  console.log(`  advise tokens:    ${tokens(usage.usage.advise)}`)
  console.log(`  translate tokens: ${tokens(usage.usage.translate)}`)
}
