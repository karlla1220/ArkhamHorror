/* The deck-upgrade advisor: POST /advise -> rule-checked swaps. The browser
 * reaches it at /advisor/ (nginx, Vite dev proxy); the caller is checked
 * against the backend's own game read (auth.ts). */

import { existsSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { arkhamDbCardSource } from '../../frontend/src/arkham/deckUpgrade/arkhamDbSource'
import { advise, PRESETS, type AdviseRequest } from './advise'
import { seatFor } from './auth'
import { resolveModel } from './models'

const env = process.env
const modelName = env.ADVISOR_MODEL ?? ''
const model = resolveModel(modelName)
const cardDir = env.ADVISOR_CARD_DIR ?? join(import.meta.dirname, '..', '..', 'frontend', 'public')
const maxRequests = Number(env.ADVISOR_MAX_CALLS ?? 5)
const port = Number(env.PORT ?? 8790)
const backendUrl = (env.ADVISOR_BACKEND_URL ?? 'http://127.0.0.1:3002').replace(/\/$/, '')

const readJson = (file: string) => JSON.parse(readFileSync(join(cardDir, file), 'utf8'))
const source = arkhamDbCardSource(readJson('cards_en.json'), readJson('taboos.json'))

const namesByLang = new Map<string, Map<string, string>>()
function names(lang: string): Map<string, string> {
  let names = namesByLang.get(lang)
  if (!names) {
    const file = `cards_${lang}.json`
    const list: { code: string; name: string }[] = existsSync(join(cardDir, file)) ? readJson(file) : readJson('cards_en.json')
    names = new Map(list.map((c) => [c.code, c.name]))
    namesByLang.set(lang, names)
  }
  return names
}

/* Requests per upgrade window (auth.ts: the investigator's XP, so it changes once
 * an upgrade is spent or new XP is earned).
 * shortcut: per-process counts, reset on restart; move to the backend's DB if the advisor runs on several replicas. */
const requests = new Map<string, number>()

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

/* The browser built this request; check the shape before trusting it. The deck,
 * XP and investigator are replaced from the backend's game read. */
function parseRequest(raw: unknown): Omit<AdviseRequest, 'xpAvailable' | 'investigator'> | string {
  const r = raw as AdviseRequest
  if (!r || typeof r !== 'object') return 'body must be an object'
  if (typeof r.gameId !== 'string' || typeof r.investigatorId !== 'string') return 'gameId and investigatorId are required'
  if (!r.deck || typeof r.deck !== 'object') return 'deck is required'
  if (!Array.isArray(r.candidates) || !r.candidates.every((c) => typeof c === 'string')) return 'candidates must be card codes'
  if (!PRESETS.includes(r.preset)) return `preset must be one of ${PRESETS.join(', ')}`
  return { ...r, lang: typeof r.lang === 'string' ? r.lang : 'en' }
}

const send = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { model: modelName })
  if (req.method !== 'POST' || req.url !== '/advise') return send(res, 404, { errorMsg: 'not found' })
  try {
    const authorization = req.headers.authorization
    if (!authorization) return send(res, 401, { errorMsg: 'Sign in to get AI recommendations' })
    const parsed = parseRequest(JSON.parse(await readBody(req)))
    if (typeof parsed === 'string') return send(res, 400, { errorMsg: parsed })
    const seat = await seatFor(backendUrl, authorization, parsed.gameId, parsed.investigatorId)
    if ('status' in seat) return send(res, seat.status, { errorMsg: seat.errorMsg })
    const key = `${parsed.gameId}:${parsed.investigatorId}:${seat.window}`
    const used = requests.get(key) ?? 0
    if (used >= maxRequests) return send(res, 429, { errorMsg: `AI recommendations are limited to ${maxRequests} per upgrade` })
    requests.set(key, used + 1)
    const lang = names(parsed.lang)
    const request = { ...parsed, deck: { ...parsed.deck, investigator_code: seat.investigator.code, slots: seat.slots }, xpAvailable: seat.xp, investigator: seat.investigator }
    send(res, 200, await advise(request, { model, modelName, source, name: (code) => lang.get(code) }))
  } catch (e) {
    console.error(e)
    send(res, 502, { errorMsg: `The AI recommendation failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}` })
  }
}).listen(port, () => console.log(`advisor on :${port} using ${modelName}`))
