/* The translate step: the advice is written in English with cards as [[code]];
 * this puts it into the player's language, keeping every placeholder. The prompt,
 * notes and glossary are BGTrans's deck_advice files (prompts/deck_advice/, see its
 * README), filled here so they can be swapped without code. */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateText, Output, type LanguageModel, type ModelMessage } from 'ai'
import { z } from 'zod'
import { placeholders } from './names'

export type TranslateItem = { id: string; text: string }
export type TranslateUsage = { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number }

export type Translator = {
  /** Translations in the same order; an item whose placeholders do not survive comes back in English. */
  translate: (items: TranslateItem[]) => Promise<TranslateItem[]>
  usage: TranslateUsage
}

const LANGUAGE: Record<string, string> = { ko: 'Korean', fr: 'French', es: 'Spanish', de: 'German', it: 'Italian', zh: 'Traditional Chinese', 'zh-cn': 'Simplified Chinese', ja: 'Japanese', pl: 'Polish', ru: 'Russian', uk: 'Ukrainian', vi: 'Vietnamese', po: 'Portuguese' }

const schema = z.object({
  items: z.array(z.object({
    id: z.string(),
    text: z.string().describe('The translation. Keep every [[code]] placeholder exactly as in the original, once per occurrence.'),
  })),
})

export type TranslatePrompts = { system: string; user: string }

/* BGTrans's deck_advice prompt for a language: system.md with its notes and glossary
 * filled in (fixed per language, so it caches), and user.md still holding {{items_json}}. */
export function loadTranslatePrompts(dir: string, lang: string): TranslatePrompts {
  const base = join(dir, 'deck_advice')
  const optional = (file: string) => (existsSync(join(base, file)) ? readFileSync(join(base, file), 'utf8') : null)
  const glossary: Record<string, string>[] = JSON.parse(optional(`${lang}/glossary.json`) ?? '[]')
  const values: Record<string, string> = {
    lang_tgt: lang,
    lang_tgt_name: LANGUAGE[lang] ?? lang,
    language_notes: (optional(`${lang}/notes.md`) ?? '').trim(),
    glossary: glossary.filter((t) => t[lang]).map((t) => `- ${t.en} → ${t[lang]}`).join('\n'),
  }
  // Unknown slots are left as written, so {{items_json}} survives for each call.
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (slot, key: string) => values[key] ?? slot)
  return { system: fill(readFileSync(join(base, 'system.md'), 'utf8')), user: fill(readFileSync(join(base, 'user.md'), 'utf8')) }
}

export function createTranslator(model: LanguageModel, prompts: TranslatePrompts, dump?: (p: { system: string; messages: ModelMessage[] }) => void): Translator {
  const usage: TranslateUsage = { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }

  async function ask(items: TranslateItem[]): Promise<Map<string, string>> {
    const messages: ModelMessage[] = [{ role: 'user', content: prompts.user.replaceAll('{{items_json}}', JSON.stringify(items, null, 2)) }]
    dump?.({ system: prompts.system, messages })
    const result = await generateText({
      model,
      // System prompt and glossary are the same for every call: a cache prefix.
      instructions: { role: 'system', content: prompts.system, providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } } },
      messages,
      abortSignal: AbortSignal.timeout(60_000),
      output: Output.object({ schema }),
      // BGTrans measured low thinking as good as the default for this job, and much cheaper.
      providerOptions: { anthropic: { effort: 'low' }, google: { thinkingConfig: { thinkingLevel: 'low' } } },
    })
    usage.input += result.usage.inputTokens ?? 0
    usage.output += result.usage.outputTokens ?? 0
    usage.reasoning += result.usage.outputTokenDetails?.reasoningTokens ?? 0
    usage.cacheRead += result.usage.inputTokenDetails?.cacheReadTokens ?? 0
    usage.cacheWrite += result.usage.inputTokenDetails?.cacheWriteTokens ?? 0
    return new Map(result.output.items.map((i) => [i.id, i.text]))
  }

  // Same placeholders, and every number of the original still there (BGTrans's check).
  // Extra numbers are allowed: "three resources" may come back as "자원 3개".
  const digits = (t: string) => t.replace(/\[\[[^\]]*\]\]/g, ' ').match(/\d+/g) ?? []
  const keepsNumbers = (from: string, to: string) => {
    const left = [...digits(to)]
    return digits(from).every((d) => { const i = left.indexOf(d); if (i < 0) return false; left.splice(i, 1); return true })
  }
  // The same cards, none lost or added. A card named again where English said "it" is fine:
  // models do that even when told not to, and the sentence still names the right card.
  const keepsCards = (from: string, to: string) => {
    const want = placeholders(from)
    const got = placeholders(to)
    return want.every((c) => got.filter((g) => g === c).length >= want.filter((w) => w === c).length) && got.every((c) => want.includes(c))
  }
  const keeps = (item: TranslateItem, text: string | undefined) =>
    text !== undefined && text.trim() !== '' && keepsCards(item.text, text) && keepsNumbers(item.text, text)

  return {
    usage,
    async translate(items) {
      if (items.length === 0) return []
      const done = new Map<string, string>()
      // One retry for the items that lost or gained a placeholder (or failed); then English.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const todo = items.filter((i) => !done.has(i.id))
        if (todo.length === 0) break
        try {
          const got = await ask(todo)
          for (const i of todo) {
            if (keeps(i, got.get(i.id))) done.set(i.id, got.get(i.id) as string)
            else console.error(`translation of ${i.id} rejected (attempt ${attempt + 1}):`, JSON.stringify({ from: i.text, to: got.get(i.id) }))
          }
        } catch (e) {
          console.error('translate failed', e)
        }
      }
      return items.map((i) => ({ id: i.id, text: done.get(i.id) ?? i.text }))
    },
  }
}
