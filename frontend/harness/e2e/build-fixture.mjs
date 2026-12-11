#!/usr/bin/env node
// Rebuilds the Gathering fixture from scratch when a backend change stops it
// importing:  node harness/e2e/build-fixture.mjs
import { fileURLToPath } from 'node:url'
import { buildGathering3p } from './fixture.mjs'

const out = fileURLToPath(new URL('./fixtures/gathering-3p.json', import.meta.url))
const gameId = await buildGathering3p(out)
console.log(`wrote ${out} (from game ${gameId})`)
