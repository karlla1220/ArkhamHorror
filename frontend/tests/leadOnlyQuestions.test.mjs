import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/* Audit of src/arkham/interpreter/leadOnlyQuestions.ts against the engine source.
 * Run after pulling backend changes from official/main: a failure here names the
 * lead-only question to review, not a bug in the client. */

const ENGINE = fileURLToPath(new URL('../../backend/arkham-api/library/', import.meta.url))
// The lead looked up just before a question is asked of them.
const LEAD_LOOKUP = /getLeadPlayer|getPlayer lead\b|leadInvestigatorIdL|<- getLead\b/
const LOOKBACK = 8

function* haskellFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* haskellFiles(path)
    else if (name.endsWith('.hs')) yield path
  }
}

// Every header the engine puts on a question it asks of the lead it just looked up.
function engineLeadHeaders() {
  const found = new Map()
  for (const path of haskellFiles(join(ENGINE, 'Arkham'))) {
    const lines = readFileSync(path, 'utf8').split('\n')
    lines.forEach((line, i) => {
      const m = line.match(/questionLabel\S*\s+"(\$[^"]+)"\s+(lead|player|leadPlayer)\b/)
      if (!m) return
      if (!LEAD_LOOKUP.test(lines.slice(Math.max(0, i - LOOKBACK), i + 1).join('\n'))) return
      found.set(m[1], path.slice(ENGINE.length))
    })
  }
  return found
}

test('lead-only questions: the audit list still matches the engine', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { LEAD_ONLY_QUESTIONS } = await server.ssrLoadModule('/src/arkham/interpreter/leadOnlyQuestions.ts')

  for (const q of LEAD_ONLY_QUESTIONS) {
    const source = readFileSync(join(ENGINE, q.engineFile), 'utf8')
    assert.ok(source.includes(`"${q.header}"`), `${q.header} is no longer in ${q.engineFile}: review the audit list`)
    const lines = source.split('\n')
    const at = lines.findIndex((l) => l.includes(`"${q.header}"`))
    assert.ok(
      LEAD_LOOKUP.test(lines.slice(Math.max(0, at - LOOKBACK), at + 1).join('\n')),
      `${q.header} (${q.asked}) no longer asks the lead: review the audit list`,
    )
  }

  // Nothing new asked of the lead without review.
  const listed = new Set(LEAD_ONLY_QUESTIONS.map((q) => q.header))
  const unreviewed = [...engineLeadHeaders()].filter(([header]) => !listed.has(header))
  assert.deepEqual(unreviewed, [], 'new lead-only questions in the engine: add them to the audit list, or note why not')
})
