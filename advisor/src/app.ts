/* The advisor's HTTP handling: POST /advise answers NDJSON, one event per line
 * (advise.ts). Refusals before the stream starts keep their HTTP status. */

import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { adviseStream, PRESETS, type AdviseDeps, type AdviseEvent, type AdviseRequest } from './advise'
import { userFromAuthorization } from './auth'

export type AppOptions = {
  deps: (lang: string) => AdviseDeps
  modelName: string
  jwtSecret: string
  maxRequests: number
  cacheSize?: number
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
      if (body.length > 2_000_000) req.destroy(new Error('body too large'))
    })
    req.on('end', () => resolve(body))
    req.on('error', reject)
  })
}

const isCode = (c: unknown) => typeof c === 'string' && c.length < 20

/* The browser built this request; check the shape before using it. Deck and XP
 * are the browser's word: the advice is only advice, the backend's upgrade
 * endpoint is the gate. */
export function parseRequest(raw: unknown): AdviseRequest | string {
  const r = raw as AdviseRequest
  if (!r || typeof r !== 'object') return 'body must be an object'
  if (typeof r.gameId !== 'string' || typeof r.investigatorId !== 'string') return 'gameId and investigatorId are required'
  if (!r.deck || typeof r.deck.slots !== 'object' || r.deck.slots === null) return 'deck.slots is required'
  if (!Object.values(r.deck.slots).every((n) => Number.isInteger(n) && n >= 0 && n <= 10)) return 'deck.slots must be card counts'
  if (typeof r.xpAvailable !== 'number' || !Number.isInteger(r.xpAvailable) || r.xpAvailable < 0 || r.xpAvailable > 500) return 'xpAvailable must be a whole number'
  if (!r.investigator || !isCode(r.investigator.code)) return 'investigator.code is required'
  if (!Array.isArray(r.candidates) || !r.candidates.every(isCode)) return 'candidates must be card codes'
  if (r.team !== undefined && (!Array.isArray(r.team) || r.team.length > 5 || !r.team.every((m) => isCode(m?.code)))) return 'team must be investigators'
  if (!PRESETS.includes(r.preset)) return `preset must be one of ${PRESETS.join(', ')}`
  const text = (s: unknown, max: number) => (typeof s === 'string' ? s.slice(0, max) : undefined)
  return {
    ...r,
    lang: typeof r.lang === 'string' ? r.lang : 'en',
    investigator: { code: r.investigator.code, name: String(r.investigator.name ?? r.investigator.code) },
    note: text(r.note, 300),
    guide: text(r.guide, 8000),
    campaign: r.campaign && { name: text(r.campaign.name, 120), played: text(r.campaign.played, 120), next: text(r.campaign.next, 120) },
    deck: { ...r.deck, investigator_code: r.deck.investigator_code ?? r.investigator.code },
  }
}

/* JSON with object keys sorted, so equal requests hash equally. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

export function requestKey(r: AdviseRequest): string {
  return createHash('sha256').update(stable({ ...r, candidates: [...r.candidates].sort() })).digest('hex')
}

export function createHandler(opts: AppOptions) {
  const requests = new Map<string, number>()
  /* Finished answers by request, so asking again replays instead of paying again.
   * shortcut: per-process LRU, lost on restart; share it if the advisor runs on several replicas. */
  const answers = new Map<string, AdviseEvent[]>()
  const cacheSize = opts.cacheSize ?? 200

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'GET' && req.url === '/health') return send(res, 200, { model: opts.modelName })
    if (req.method !== 'POST' || req.url !== '/advise') return send(res, 404, { errorMsg: 'not found' })

    const user = userFromAuthorization(req.headers.authorization, opts.jwtSecret)
    if (!user) return send(res, 401, { errorMsg: 'Sign in to get AI recommendations' })
    let body: unknown
    try {
      body = JSON.parse(await readBody(req))
    } catch {
      return send(res, 400, { errorMsg: 'body must be JSON' })
    }
    const parsed = parseRequest(body)
    if (typeof parsed === 'string') return send(res, 400, { errorMsg: parsed })

    const key = requestKey(parsed)
    const cached = answers.get(key)
    if (!cached) {
      /* Requests per user, game, investigator and upgrade: the XP on hand only changes
       * between upgrades, so it tells one upgrade window from the next.
       * shortcut: per-process counts, reset by a restart; a client can vary the XP it sends,
       * as it can every other field, since the token is the only check. */
      const limitKey = `${user}:${parsed.gameId}:${parsed.investigatorId}:${parsed.xpAvailable}`
      const used = requests.get(limitKey) ?? 0
      if (used >= opts.maxRequests) return send(res, 429, { errorMsg: `AI recommendations are limited to ${opts.maxRequests} per upgrade` })
      requests.set(limitKey, used + 1)
    }

    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
    const write = (e: unknown) => res.write(`${JSON.stringify(e)}\n`)
    if (cached) {
      answers.delete(key)
      answers.set(key, cached)
      for (const e of cached) write(e.type === 'done' ? { ...e, cached: true } : e)
      return res.end()
    }
    const events: AdviseEvent[] = []
    try {
      for await (const e of adviseStream(parsed, opts.deps(parsed.lang))) {
        events.push(e)
        write(e)
      }
      answers.set(key, events)
      if (answers.size > cacheSize) answers.delete(answers.keys().next().value as string)
    } catch (e) {
      console.error(e)
      write({ type: 'error', errorMsg: `The AI recommendation failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}` })
    }
    res.end()
  }
}
