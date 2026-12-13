/* Compare translation models on BGTrans's deck_advice examples (prompts/deck_advice/<lang>/examples.json).
 * Each model translates the whole batch `runs` times with the advisor's own prompt and is scored on
 * what the advisor checks (placeholders kept, numbers kept) plus glossary terms of the reference,
 * 합니다체 slips and particle forms after a placeholder.
 *
 *   npx esbuild scripts/eval-translate.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/eval-translate.mjs
 *   OPENROUTER_API_KEY=… GOOGLE_GENERATIVE_AI_API_KEY=… ANTHROPIC_API_KEY=… \
 *     node dist/eval-translate.mjs 3 openrouter:google/gemma-4-26b-a4b-it google:gemini-4-hydrogen
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import { resolveModel } from '../src/models'
import { placeholderBag } from '../src/names'
import { loadTranslatePrompts } from '../src/translate'

const lang = process.env.EVAL_LANG ?? 'ko'
const [runsArg, ...specs] = process.argv.slice(2)
const runs = Number(runsArg)
if (!runs || specs.length === 0) throw new Error('usage: eval-translate.mjs <runs> <provider:model>…')

const dir = join(process.cwd(), 'prompts')
const prompts = loadTranslatePrompts(dir, lang)
const examples: { id: string; text: string; expected: string }[] = JSON.parse(readFileSync(join(dir, 'deck_advice', lang, 'examples.json'), 'utf8'))
const glossary: Record<string, string>[] = JSON.parse(readFileSync(join(dir, 'deck_advice', lang, 'glossary.json'), 'utf8'))
const terms = [...new Set(glossary.map((t) => t[lang]).filter((t) => t && t.length >= 2 && !t.includes('(')))]

// USD per million tokens (input, output), for the cost column only.
const PRICE: Record<string, [number, number]> = {
  'google:gemini-4-hydrogen': [1.5, 7.5],
  'anthropic:claude-haiku-5-5': [0.1, 0.5],
  'openrouter:google/gemma-4-26b-a4b-it': [0.0675, 0.2025],
  'openrouter:google/gemma-4-31b-it': [0.2, 0.4],
}

const schema = z.object({ items: z.array(z.object({ id: z.string(), text: z.string() })) })
const items = examples.map(({ id, text }) => ({ id, text }))
const digits = (t: string) => t.replace(/\[\[[^\]]*\]\]/g, ' ').match(/\d+/g) ?? []
const keepsNumbers = (from: string, to: string) => {
  const left = [...digits(to)]
  return digits(from).every((d) => { const i = left.indexOf(d); if (i < 0) return false; left.splice(i, 1); return true })
}
// The after-consonant forms the prompt asks the model not to write; the advisor still fixes them.
const consonantForm = /\]\](은|이|을|과|으로|이랑|이나|이라도|이라는|이라고|이에요)(?![가-힣])/
const formal = /(니다|습니까)[.!?]?\s*$/m

for (const spec of specs) {
  const model = resolveModel(spec)
  const score = { items: 0, kept: 0, numbers: 0, terms: 0, termsWanted: 0, formal: 0, consonant: 0, ms: 0, input: 0, output: 0, failed: 0 }
  let sample: Map<string, string> | null = null
  for (let r = 0; r < runs; r += 1) {
    const started = Date.now()
    try {
      const result = await generateText({
        model,
        instructions: prompts.system,
        prompt: prompts.user.replaceAll('{{items_json}}', JSON.stringify(items, null, 2)),
        output: Output.object({ schema }),
        providerOptions: { anthropic: { effort: 'low' }, google: { thinkingConfig: { thinkingLevel: 'low' } } },
      })
      score.ms += Date.now() - started
      score.input += result.usage.inputTokens ?? 0
      score.output += result.usage.outputTokens ?? 0
      const got = new Map(result.output.items.map((i) => [i.id, i.text]))
      sample ??= got
      for (const ex of examples) {
        const text = got.get(ex.id) ?? ''
        score.items += 1
        if (text && placeholderBag(text) === placeholderBag(ex.text)) score.kept += 1
        if (text && keepsNumbers(ex.text, text)) score.numbers += 1
        const wanted = terms.filter((t) => ex.expected.includes(t))
        score.termsWanted += wanted.length
        score.terms += wanted.filter((t) => text.includes(t)).length
        if (formal.test(text)) score.formal += 1
        if (consonantForm.test(text)) score.consonant += 1
      }
    } catch (e) {
      score.failed += 1
      console.error(`${spec} run ${r + 1} failed:`, (e as Error).message.split('\n')[0])
    }
  }
  const ok = runs - score.failed
  const [pi, po] = PRICE[spec] ?? [0, 0]
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '-')
  console.log(`\n=== ${spec}  (${ok}/${runs} runs answered)`)
  console.log(`placeholders kept ${pct(score.kept, score.items)} · numbers kept ${pct(score.numbers, score.items)} · glossary terms ${pct(score.terms, score.termsWanted)} · 합니다체 items ${score.formal} · after-consonant particle ${score.consonant}`)
  if (ok) {
    const cost = ((score.input / ok) * pi + (score.output / ok) * po) / 1e6
    console.log(`per batch: ${Math.round(score.ms / ok)} ms · tokens in ${Math.round(score.input / ok)} out ${Math.round(score.output / ok)} · ≈ $${cost.toFixed(5)}`)
  }
  for (const ex of examples) console.log(`  ${ex.id}: ${sample?.get(ex.id) ?? '(none)'}`)
}
