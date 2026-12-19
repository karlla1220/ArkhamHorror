/* The advisor's HTTP handling: POST /advise answers NDJSON, one event per line
 * (advise.ts). Refusals before the stream starts keep their HTTP status. */

import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { adviseStream, type AdviseDeps, type AdviseEvent, type AdviseRequest } from './advise'
import { userFromAuthorization } from './auth'
import { openAnswerCache, type AnswerCache } from './cache'
import { systemPrompt } from './prompt'

export type AppOptions = {
  deps: (lang: string) => AdviseDeps
  modelName: string
  jwtSecret: string
  maxRequests: number
  /** Finished answers (cache.ts); an in-memory SQLite when none is given. */
  cache?: AnswerCache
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
  const text = (s: unknown, max: number) => (typeof s === 'string' ? s.slice(0, max) : undefined)
  return {
    ...r,
    lang: typeof r.lang === 'string' ? r.lang : 'en',
    investigator: { code: r.investigator.code, name: String(r.investigator.name ?? r.investigator.code) },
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

/* The instructions are part of the key: an answer given under older ones is not replayed. */
export function requestKey(r: AdviseRequest): string {
  return createHash('sha256').update(systemPrompt()).update(stable({ ...r, candidates: [...r.candidates].sort() })).digest('hex')
}

type Line = AdviseEvent | { type: 'error'; errorMsg: string }

/* An answer still being generated: the lines so far, and who is reading it now. */
type Flight = { lines: Line[]; readers: Set<{ push(line: Line): void; end(): void }>; finished: boolean }

export function createHandler(opts: AppOptions) {
  const requests = new Map<string, number>()
  // Finished answers by request, so asking again replays instead of paying again.
  const answers = opts.cache ?? openAnswerCache(':memory:')
  // Answers being generated, so the same ask joins instead of paying twice (one process only).
  const flights = new Map<string, Flight>()

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  /* Generate apart from any response: a reader going away never cancels it, so it
   * runs to the end and is cached for whoever asks next. */
  function fly(key: string, request: AdviseRequest): Flight {
    const flight: Flight = { lines: [], readers: new Set(), finished: false }
    flights.set(key, flight)
    const emit = (line: Line) => {
      flight.lines.push(line)
      for (const r of flight.readers) r.push(line)
    }
    void (async () => {
      let ok = false
      try {
        for await (const e of adviseStream(request, opts.deps(request.lang))) emit(e)
        ok = true
      } catch (e) {
        console.error(e)
        emit({ type: 'error', errorMsg: `The AI recommendation failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}` })
      }
      try {
        // Stored before the flight is dropped, so a new ask always finds one or the other.
        // A failed answer is never stored.
        if (ok) answers.set(key, flight.lines as AdviseEvent[])
      } catch (e) {
        // A full or read-only cache must not take the advisor down: the answer was already sent.
        console.error('answer cache write failed', e)
      } finally {
        flight.finished = true
        flights.delete(key)
        for (const r of flight.readers) r.end()
      }
    })()
    return flight
  }

  /* Write a flight to one response: what it has so far, then the rest as it comes.
   * `mark` flags the final `done` of a replayed (cached) or joined answer. */
  function follow(res: ServerResponse, flight: Flight, mark?: 'cached' | 'joined') {
    const write = (line: Line) => {
      if (res.writableEnded || res.destroyed) return
      res.write(`${JSON.stringify(mark && line.type === 'done' ? { ...line, [mark]: true } : line)}\n`)
    }
    for (const line of flight.lines) write(line)
    if (flight.finished) return res.end()
    const reader = { push: write, end: () => res.end() }
    flight.readers.add(reader)
    res.on('close', () => flight.readers.delete(reader))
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
    let cached: AdviseEvent[] | undefined
    try {
      cached = answers.get(key)
    } catch (e) {
      console.error('answer cache read failed', e) // treated as no answer yet
    }
    const flying = cached ? undefined : flights.get(key)
    if (!cached && !flying) {
      /* Requests per user, game, investigator and upgrade: the XP on hand only changes
       * between upgrades, so it tells one upgrade window from the next. A replayed or
       * joined answer is not counted.
       * shortcut: per-process counts, reset by a restart; a client can vary the XP it sends,
       * as it can every other field, since the token is the only check. */
      const limitKey = `${user}:${parsed.gameId}:${parsed.investigatorId}:${parsed.xpAvailable}`
      const used = requests.get(limitKey) ?? 0
      if (used >= opts.maxRequests) return send(res, 429, { errorMsg: `AI recommendations are limited to ${opts.maxRequests} per upgrade` })
      requests.set(limitKey, used + 1)
    }

    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
    // Send the 200 now: the first line can be a long model call away.
    res.flushHeaders()
    if (cached) return follow(res, { lines: cached, readers: new Set(), finished: true }, 'cached')
    follow(res, flying ?? fly(key, parsed), flying ? 'joined' : undefined)
  }
}
