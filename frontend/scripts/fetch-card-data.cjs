#!/usr/bin/env node
/*
 * Downloads ArkhamDB card metadata exports into frontend/public/cards_*.json,
 * and the taboo lists into frontend/public/taboos.json (deck-upgrade XP reads them).
 *
 * English lives at arkhamdb.com; translations use the language subdomain
 * (for example zh.arkhamdb.com). After refreshing, pass --slim or run
 * `npm run slim-cards` to regenerate frontend/public/cards/cards_*.json.
 *
 * Usage:
 *   node scripts/fetch-card-data.cjs
 *   node scripts/fetch-card-data.cjs --langs en,zh --slim
 *
 * Environment:
 *   ARKHAMDB_CARD_LANGS=en,zh,fr   Override languages to fetch
 *   ARKHAMDB_TIMEOUT_MS=60000      Per-request timeout
 */

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const DEFAULT_LANGS = [
  'en',
  'de',
  'es',
  'fr',
  'it',
  'ko',
  'pl',
  'po',
  'ru',
  'uk',
  'zh',
]

// Local app historically uses cards_po.json. ArkhamDB's Portuguese subdomain is pt.
const HOST_LANG = {
  en: '',
  po: 'pt',
}

const args = process.argv.slice(2)
const hasArg = (name) => args.includes(name)
const valueArg = (name) => {
  const i = args.indexOf(name)
  return i === -1 ? null : args[i + 1]
}

if (hasArg('--help') || hasArg('-h')) {
  console.log(`Usage: node scripts/fetch-card-data.cjs [--langs en,zh,fr] [--slim]\n\nDownloads ArkhamDB /api/public/cards/?encounter=1 exports to frontend/public/cards_*.json.\n`)
  process.exit(0)
}

const root = path.join(__dirname, '..')
const publicDir = path.join(root, 'public')
const timeoutMs = Number(process.env.ARKHAMDB_TIMEOUT_MS || 60000)
const langs = (valueArg('--langs') || process.env.ARKHAMDB_CARD_LANGS || DEFAULT_LANGS.join(','))
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

function hostForLang(lang) {
  const hostLang = HOST_LANG[lang] ?? lang
  return hostLang ? `${hostLang}.arkhamdb.com` : 'arkhamdb.com'
}

function urlForLang(lang) {
  return `https://${hostForLang(lang)}/api/public/cards/?encounter=1`
}

async function getArray(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`)
    const data = JSON.parse(await response.text())
    if (!Array.isArray(data)) throw new Error(`${url} did not return a JSON array`)
    return data
  } finally {
    clearTimeout(timer)
  }
}

// The bulk export leaves out some released packs (Traces to Nowhere in December 2026) that the
// per-pack endpoint serves. Append every pack ArkhamDB knows cards for but the bulk list lacks.
async function missingPackCards(lang, data) {
  const host = hostForLang(lang)
  const present = new Set(data.map((card) => card.pack_code))
  const packs = await getArray(`https://${host}/api/public/packs/`)
  const extra = []
  for (const pack of packs) {
    if (!pack.known || present.has(pack.code)) continue
    const cards = await getArray(`https://${host}/api/public/cards/${encodeURIComponent(pack.code)}?encounter=1`)
    if (cards.length) console.log(`  + ${cards.length} cards from pack ${pack.code} (missing from the bulk export)`)
    extra.push(...cards)
  }
  return extra
}

/* ArkhamDB nests a hidden face (a story back such as 73019b "Luck Running Out") inside
 * its front as linked_card, so it has no record of its own and the index lends it the
 * front's record (buildCardIndex in stores/dbCards.ts), whose back_* fields are empty.
 * File each nested face under its own code, after the cards, unless one exists already. */
function withLinkedCards(cards) {
  const codes = new Set(cards.map((card) => card.code))
  const linked = []
  for (const card of cards) {
    const face = card.linked_card
    if (!face?.code || codes.has(face.code)) continue
    codes.add(face.code)
    linked.push(face)
  }
  if (linked.length) console.log(`  + ${linked.length} linked faces filed under their own codes`)
  return [...cards, ...linked]
}

async function fetchJson(lang) {
  const url = urlForLang(lang)
  process.stdout.write(`${lang}: fetching ${url} ... `)
  const bulk = await getArray(url)
  console.log(`${bulk.length} cards`)
  const data = withLinkedCards([...bulk, ...(await missingPackCards(lang, bulk))])

  const pretty = `${JSON.stringify(data, null, 2)}\n`
  const out = path.join(publicDir, `cards_${lang}.json`)
  const tmp = `${out}.tmp`
  fs.writeFileSync(tmp, pretty)
  fs.renameSync(tmp, out)

  console.log(`${lang}: ${data.length} cards -> ${path.relative(root, out)}`)
}

/* Every taboo list, as ArkhamDB's API gives it: `id` is the decklist's taboo_id, and
 * `cards` is a JSON string of per-card changes (`xp` is the taboo's XP change). */
async function fetchTaboos() {
  const url = 'https://arkhamdb.com/api/public/taboos/'
  const data = await getArray(url)
  const out = path.join(publicDir, 'taboos.json')
  fs.writeFileSync(`${out}.tmp`, `${JSON.stringify(data, null, 2)}\n`)
  fs.renameSync(`${out}.tmp`, out)
  console.log(`taboos: ${data.length} lists -> ${path.relative(root, out)}`)
}

async function main() {
  fs.mkdirSync(publicDir, { recursive: true })

  const failures = []
  try {
    await fetchTaboos()
  } catch (error) {
    failures.push(['taboos', error])
    console.error(`failed: ${error.message}`)
  }
  for (const lang of langs) {
    try {
      await fetchJson(lang)
    } catch (error) {
      failures.push([lang, error])
      console.error(`failed: ${error.message}`)
    }
  }

  if (failures.length > 0) {
    console.error('\nFailed:')
    for (const [lang, error] of failures) console.error(`  ${lang}: ${error.message}`)
    process.exitCode = 1
    return
  }

  if (hasArg('--slim')) {
    console.log('\nRegenerating slim card metadata...')
    const result = spawnSync(process.execPath, ['scripts/slim-cards.cjs'], {
      cwd: root,
      stdio: 'inherit',
    })
    if (result.status !== 0) process.exit(result.status ?? 1)
  } else {
    console.log('\nDone. Run `npm run slim-cards` to regenerate frontend/public/cards/cards_*.json.')
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
