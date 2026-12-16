#!/usr/bin/env node
// Rebuilds a fixture from scratch when a backend change stops it importing:
//   node harness/e2e/build-fixture.mjs [gathering-3p|curtain-call-3p|gathering-athena-3p]   (default gathering-3p)
import { fileURLToPath } from 'node:url'
import { buildFixture, FIXTURES } from './fixture.mjs'

const name = process.argv[2] ?? 'gathering-3p'
if (!FIXTURES[name]) throw new Error(`no fixture ${name}: ${Object.keys(FIXTURES).join(', ')}`)
const out = fileURLToPath(new URL(`./fixtures/${name}.json`, import.meta.url))
const gameId = await buildFixture(out, FIXTURES[name])
console.log(`wrote ${out} (from game ${gameId})`)
