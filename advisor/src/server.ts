/* The deck-upgrade advisor: POST /advise -> rule-checked swaps. The browser
 * reaches it at /advisor/ (nginx, Vite dev proxy). The caller must hold a login
 * token the backend issued (auth.ts); the deck and XP are the browser's word,
 * which is fine for advice: the backend's upgrade endpoint is the real gate. */

import { existsSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import { join } from 'node:path'
import { arkhamDbCardSource } from '../../frontend/src/arkham/deckUpgrade/arkhamDbSource'
import { advise, PRESETS, type AdviseRequest } from './advise'
import { userFromAuthorization } from './auth'
import { resolveModel } from './models'

const env = process.env
const modelName = env.ADVISOR_MODEL ?? ''
const model = resolveModel(modelName)
const cardDir = env.ADVISOR_CARD_DIR ?? join(import.meta.dirname, '..', '..', 'frontend', 'public')
const maxRequests = Number(env.ADVISOR_MAX_CALLS ?? 5)
const port = Number(env.PORT ?? 8790)
// The backend's settings.yml falls back to this same constant when JWT_SECRET is unset; match it.
const jwtSecret = env.JWT_SECRET || 'arkhamhorrorlcgarkhamhorrorlcgarkhamhorrorlcg'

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

/* Requests per user, game, investigator and upgrade: the XP on hand only changes
 * between upgrades, so it tells one upgrade window from the next.
 * shortcut: per-process counts, reset by a restart; a client can vary the XP it sends,
 * as it can every other field, since the token is the only check. */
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

/* The browser built this request; check the shape before using it. */
function parseRequest(raw: unknown): AdviseRequest | string {
  const r = raw as AdviseRequest
  if (!r || typeof r !== 'object') return 'body must be an object'
  if (typeof r.gameId !== 'string' || typeof r.investigatorId !== 'string') return 'gameId and investigatorId are required'
  if (!r.deck || typeof r.deck.slots !== 'object' || r.deck.slots === null) return 'deck.slots is required'
  if (!Object.values(r.deck.slots).every((n) => Number.isInteger(n) && n >= 0 && n <= 10)) return 'deck.slots must be card counts'
  if (typeof r.xpAvailable !== 'number' || !Number.isInteger(r.xpAvailable) || r.xpAvailable < 0 || r.xpAvailable > 500) return 'xpAvailable must be a whole number'
  if (!r.investigator || typeof r.investigator.code !== 'string') return 'investigator.code is required'
  if (!Array.isArray(r.candidates) || !r.candidates.every((c) => typeof c === 'string')) return 'candidates must be card codes'
  if (!PRESETS.includes(r.preset)) return `preset must be one of ${PRESETS.join(', ')}`
  return { ...r, lang: typeof r.lang === 'string' ? r.lang : 'en', investigator: { code: r.investigator.code, name: String(r.investigator.name ?? r.investigator.code) } }
}

const send = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { model: modelName })
  if (req.method !== 'POST' || req.url !== '/advise') return send(res, 404, { errorMsg: 'not found' })
  try {
    const user = userFromAuthorization(req.headers.authorization, jwtSecret)
    if (!user) return send(res, 401, { errorMsg: 'Sign in to get AI recommendations' })
    let body: unknown
    try {
      body = JSON.parse(await readBody(req))
    } catch {
      return send(res, 400, { errorMsg: 'body must be JSON' })
    }
    const parsed = parseRequest(body)
    if (typeof parsed === 'string') return send(res, 400, { errorMsg: parsed })
    const key = `${user}:${parsed.gameId}:${parsed.investigatorId}:${parsed.xpAvailable}`
    const used = requests.get(key) ?? 0
    if (used >= maxRequests) return send(res, 429, { errorMsg: `AI recommendations are limited to ${maxRequests} per upgrade` })
    requests.set(key, used + 1)
    const lang = names(parsed.lang)
    const request = { ...parsed, deck: { ...parsed.deck, investigator_code: parsed.deck.investigator_code ?? parsed.investigator.code } }
    send(res, 200, await advise(request, { model, modelName, source, name: (code) => lang.get(code) }))
  } catch (e) {
    console.error(e)
    send(res, 502, { errorMsg: `The AI recommendation failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}` })
  }
}).listen(port, () => console.log(`advisor on :${port} using ${modelName}`))
