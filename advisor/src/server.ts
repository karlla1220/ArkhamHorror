/* The deck-upgrade advisor: POST /advise -> rule-checked swaps as NDJSON. The
 * browser reaches it at /advisor/ (nginx, Vite dev proxy). The caller must hold
 * a login token the backend issued (auth.ts). */

import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { arkhamDbCardSource } from '../../frontend/src/arkham/deckUpgrade/arkhamDbSource'
import type { AdviseDeps } from './advise'
import { createHandler } from './app'
import { resolveModel } from './models'
import type { RawCard } from './prompt'

const env = process.env
const modelName = env.ADVISOR_MODEL ?? ''
const model = resolveModel(modelName)
const cardDir = env.ADVISOR_CARD_DIR ?? join(import.meta.dirname, '..', '..', 'frontend', 'public')
// The backend's settings.yml falls back to this same constant when JWT_SECRET is unset; match it.
const jwtSecret = env.JWT_SECRET || 'arkhamhorrorlcgarkhamhorrorlcgarkhamhorrorlcg'
// "-" writes every prompt to stderr; any other value is a file the prompts are appended to.
const dumpTo = env.ADVISOR_DUMP_PROMPT

const readJson = (file: string) => JSON.parse(readFileSync(join(cardDir, file), 'utf8'))
const english: RawCard[] = readJson('cards_en.json')
const byCode = new Map(english.map((c) => [c.code, c]))
const source = arkhamDbCardSource(english as never, readJson('taboos.json'))

const namesByLang = new Map<string, Map<string, string>>()
function names(lang: string): Map<string, string> {
  let found = namesByLang.get(lang)
  if (!found) {
    const file = `cards_${lang}.json`
    const list: { code: string; name: string }[] = /^[a-z-]+$/.test(lang) && existsSync(join(cardDir, file)) ? readJson(file) : english
    found = new Map(list.map((c) => [c.code, c.name]))
    namesByLang.set(lang, found)
  }
  return found
}

const dump: AdviseDeps['dump'] = dumpTo
  ? (prompt) => {
      const text = `===== ${new Date().toISOString()}\n${JSON.stringify(prompt, null, 2)}\n`
      if (dumpTo === '-') process.stderr.write(text)
      else appendFileSync(dumpTo, text)
    }
  : undefined

const handler = createHandler({
  modelName,
  jwtSecret,
  maxRequests: Number(env.ADVISOR_MAX_CALLS ?? 5),
  deps: (lang) => {
    const localized = names(lang)
    return { model, modelName, source, cards: { card: (code) => byCode.get(code), name: (code) => localized.get(code) }, dump }
  },
})

const port = Number(env.PORT ?? 8790)
createServer((req, res) => void handler(req, res)).listen(port, () => console.log(`advisor on :${port} using ${modelName}`))
