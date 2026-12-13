/* The deck-upgrade advisor: POST /advise -> rule-checked swaps as NDJSON. The
 * browser reaches it at /advisor/ (nginx, Vite dev proxy). The caller must hold
 * a login token the backend issued (auth.ts). */

import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { arkhamDbCardSource } from '../../frontend/src/arkham/deckUpgrade/arkhamDbSource'
import { THINKING, type AdviseDeps, type Thinking } from './advise'
import { createHandler } from './app'
import { openAnswerCache } from './cache'
import { resolveModel } from './models'
import type { RawCard } from './prompt'
import { createTranslator, loadTranslatePrompts, type TranslatePrompts } from './translate'

const env = process.env
const modelName = env.ADVISOR_MODEL ?? ''
const model = resolveModel(modelName)
// low | medium | high for the advice call (translation stays low); unset = the provider's default.
const thinking = (env.ADVISOR_THINKING || undefined) as Thinking | undefined
if (thinking && !THINKING.includes(thinking)) throw new Error(`ADVISOR_THINKING must be one of ${THINKING.join(', ')}, got "${thinking}"`)
const translateModel = env.ADVISOR_TRANSLATE_MODEL ? resolveModel(env.ADVISOR_TRANSLATE_MODEL) : model
// prompts/ sits beside the bundle in the image (/app/prompts) and one level up in a checkout (advisor/dist -> advisor/prompts).
const promptDir = env.ADVISOR_TRANSLATE_PROMPT_DIR
  ?? [join(import.meta.dirname, 'prompts'), join(import.meta.dirname, '..', 'prompts')].find((d) => existsSync(d))
  ?? join(import.meta.dirname, 'prompts')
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

const translatePrompts = new Map<string, TranslatePrompts | null>()
function promptsFor(lang: string): TranslatePrompts | null {
  if (!translatePrompts.has(lang)) {
    try {
      translatePrompts.set(lang, loadTranslatePrompts(promptDir, lang))
    } catch (e) {
      // No prompt files: the advice stays in English (with the real card names).
      console.error(`no translate prompt in ${promptDir}`, e)
      translatePrompts.set(lang, null)
    }
  }
  return translatePrompts.get(lang) ?? null
}

// In a checkout beside the bundle (advisor/dist); compose puts it on a volume (/data).
const cache = openAnswerCache(env.ADVISOR_CACHE_DB || join(import.meta.dirname, 'advisor-cache.sqlite'), { maxRows: Number(env.ADVISOR_CACHE_MAX || 2000) })

const handler = createHandler({
  cache,
  modelName,
  jwtSecret,
  maxRequests: Number(env.ADVISOR_MAX_CALLS ?? 5),
  deps: (lang) => {
    const localized = names(lang)
    const prompts = lang === 'en' ? null : promptsFor(lang)
    return {
      model, modelName, source, dump, thinking,
      cards: { card: (code) => byCode.get(code), name: (code) => localized.get(code) },
      // One per request: its usage is this request's.
      translator: prompts ? createTranslator(translateModel, prompts, dump) : undefined,
    }
  },
})

const port = Number(env.PORT ?? 8790)
createServer((req, res) => void handler(req, res)).listen(port, () => console.log(`advisor on :${port} using ${modelName}`))
