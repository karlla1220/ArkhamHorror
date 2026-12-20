// Lays frontend/translation-overrides/ko.json over the committed public/cards_ko.json
// with the importer's own code. The committed file already carries ko.json, so this changes
// nothing until ko.json is edited.
// shortcut: an entry deleted from ko.json keeps its old text, re-import (ko/README.md) to drop it.
const fs = require('fs')
const path = require('path')
const { buildLocalizedCards, loadOverrides } = require('../frontend/scripts/import-card-translations.cjs')

const frontend = path.join(__dirname, '..', 'frontend')
const file = path.join(frontend, 'public', 'cards_ko.json')
const overrides = loadOverrides(frontend, 'ko')
const before = fs.readFileSync(file, 'utf8')
const { cards, stats } = buildLocalizedCards(JSON.parse(before), new Map(), {}, overrides)

if (stats.overridden !== overrides.size) {
  const known = new Set(cards.map((card) => card.code))
  const missing = [...overrides.keys()].filter((code) => !known.has(code))
  console.error(`ko.json names cards that cards_ko.json does not have: ${missing.join(', ')}`)
  process.exit(1)
}

const after = `${JSON.stringify(cards, null, 2)}\n`
if (after !== before) fs.writeFileSync(file, after)
console.log(`ko.json: ${stats.overridden} cards applied, cards_ko.json ${after === before ? 'already up to date' : 'updated'}`)
