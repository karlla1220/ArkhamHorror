/* The translate step: the advice is written in English with cards as [[code]];
 * this puts it into the player's language, keeping every placeholder. The prompt
 * and glossary are files (prompts/translate.{system,user}.md, glossary.<lang>.json)
 * so they can be swapped without code. */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateText, Output, type LanguageModel, type ModelMessage } from 'ai'
import { z } from 'zod'
import { placeholderBag } from './names'

export type TranslateItem = { id: string; text: string }
export type TranslateUsage = { input: number; output: number; cacheRead: number; cacheWrite: number }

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

/* The prompt files for a language, with {{language}} and {{glossary}} filled in. */
export function loadTranslatePrompts(dir: string, lang: string): TranslatePrompts {
  const read = (file: string) => readFileSync(join(dir, file), 'utf8').replace(/<!--[\s\S]*?-->\s*/g, '')
  const glossaryFile = join(dir, `glossary.${lang}.json`)
  const glossary: Record<string, string> = existsSync(glossaryFile) ? JSON.parse(readFileSync(glossaryFile, 'utf8')) : {}
  const language = LANGUAGE[lang] ?? lang
  const fill = (s: string) => s
    .replaceAll('{{language}}', language)
    .replaceAll('{{glossary}}', Object.entries(glossary).map(([en, t]) => `- ${en}: ${t}`).join('\n') || '- (none)')
  return { system: fill(read('translate.system.md')), user: fill(read('translate.user.md')) }
}

export function createTranslator(model: LanguageModel, prompts: TranslatePrompts, dump?: (p: { system: string; messages: ModelMessage[] }) => void): Translator {
  const usage: TranslateUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

  async function ask(items: TranslateItem[]): Promise<Map<string, string>> {
    const messages: ModelMessage[] = [{ role: 'user', content: prompts.user.replaceAll('{{items}}', JSON.stringify(items, null, 2)) }]
    dump?.({ system: prompts.system, messages })
    const result = await generateText({
      model,
      // System prompt and glossary are the same for every call: a cache prefix.
      instructions: { role: 'system', content: prompts.system, providerOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } } },
      messages,
      output: Output.object({ schema }),
    })
    usage.input += result.usage.inputTokens ?? 0
    usage.output += result.usage.outputTokens ?? 0
    usage.cacheRead += result.usage.inputTokenDetails?.cacheReadTokens ?? 0
    usage.cacheWrite += result.usage.inputTokenDetails?.cacheWriteTokens ?? 0
    return new Map(result.output.items.map((i) => [i.id, i.text]))
  }

  const keeps = (item: TranslateItem, text: string | undefined) => text !== undefined && text.trim() !== '' && placeholderBag(text) === placeholderBag(item.text)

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
          for (const i of todo) if (keeps(i, got.get(i.id))) done.set(i.id, got.get(i.id) as string)
        } catch (e) {
          console.error('translate failed', e)
        }
      }
      return items.map((i) => ({ id: i.id, text: done.get(i.id) ?? i.text }))
    },
  }
}
