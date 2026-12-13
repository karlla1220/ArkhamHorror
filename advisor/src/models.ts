import { anthropic } from '@ai-sdk/anthropic'
import { deepseek } from '@ai-sdk/deepseek'
import { google } from '@ai-sdk/google'
import { openai } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import type { LanguageModel } from 'ai'

/* ADVISOR_MODEL is `provider:model`, e.g. anthropic:claude-haiku-5-5 or
 * google:gemini-4-hydrogen. Keys come from each provider's own env var
 * (ANTHROPIC_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY, OPENAI_API_KEY,
 * DEEPSEEK_API_KEY, OPENROUTER_API_KEY for `openrouter:<vendor/model>`);
 * `compatible:` takes ADVISOR_BASE_URL + ADVISOR_API_KEY. */
export function resolveModel(spec: string, env: Record<string, string | undefined> = process.env): LanguageModel {
  const i = spec.indexOf(':')
  if (i <= 0 || i === spec.length - 1) throw new Error(`ADVISOR_MODEL must be provider:model, got "${spec}"`)
  const provider = spec.slice(0, i)
  const id = spec.slice(i + 1)
  switch (provider) {
    case 'anthropic': return anthropic(id)
    case 'google': return google(id)
    case 'openai': return openai(id)
    case 'deepseek': return deepseek(id)
    case 'openrouter':
      return createOpenAICompatible({ name: 'openrouter', baseURL: 'https://openrouter.ai/api/v1', apiKey: env.OPENROUTER_API_KEY, supportsStructuredOutputs: true })(id)
    case 'compatible': {
      if (!env.ADVISOR_BASE_URL) throw new Error('compatible: needs ADVISOR_BASE_URL')
      return createOpenAICompatible({ name: 'compatible', baseURL: env.ADVISOR_BASE_URL, apiKey: env.ADVISOR_API_KEY })(id)
    }
    default: throw new Error(`Unknown provider "${provider}" in ADVISOR_MODEL`)
  }
}
