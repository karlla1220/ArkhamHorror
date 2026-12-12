#!/usr/bin/env node
// Card thumbnails for the places the board draws a card small (hand, HUD tiles, log and
// attachment chips): a jpg decodes several times faster than the 1050 px avif it is cut from.
// Each card is made at a few sizes so the browser never shrinks one by 2x or more: Chrome's GPU
// raster shrinks without mipmaps, and a card drawn far under its size aliases (thumbOf picks).
// Card images are not in git, so neither are these: run it where the images are, and serve its
// output at /img/arkham/thumbs/.
//   node scripts/card-thumbs.mjs
//   CARDS_DIR=… KO_CARDS_DIR=… THUMBS_DIR=… node scripts/card-thumbs.mjs   (the Mac mini deploy)
// Incremental: a thumb newer than its source is kept. Writes index.json, the sizes and the cards
// that have a thumb ({ "sides": [...], "cards": [...], "ko/cards": [...] }); the frontend asks
// only for those (thumbOf).
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const img = resolve(root, 'public/img/arkham')
const sources = { cards: process.env.CARDS_DIR ?? resolve(img, 'cards'), 'ko/cards': process.env.KO_CARDS_DIR ?? resolve(img, 'ko/cards') }
const out = process.env.THUMBS_DIR ?? resolve(img, 'thumbs')
// Longest side, px. 600: a HUD tile draws a card up to ~300 CSS px tall, at 2x; 75: a log chip at 1x.
const SIDES = [75, 150, 300, 600]

const jobs = []
const index = { sides: SIDES }
for (const [folder, dir] of Object.entries(sources)) {
  if (!existsSync(dir)) { console.log(`skip ${folder}: no ${dir}`); continue }
  for (const side of SIDES) mkdirSync(resolve(out, String(side), folder), { recursive: true })
  // The frontend asks for cards/<art>.avif; thumbs are made for each of those.
  const names = readdirSync(dir).filter((f) => f.endsWith('.avif')).map((f) => f.slice(0, -5))
  index[folder] = names.sort()
  for (const n of names) {
    const from = resolve(dir, `${n}.avif`)
    const stale = SIDES.filter((side) => {
      const to = resolve(out, String(side), folder, `${n}.jpg`)
      return !existsSync(to) || statSync(to).mtimeMs < statSync(from).mtimeMs
    })
    if (stale.length) jobs.push([folder, n, from, stale])
  }
}
console.log(`${jobs.length} to make`)

let done = 0
const failed = []
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  while (jobs.length) {
    const [folder, n, from, stale] = jobs.pop()
    try {
      // Decoded once (the avif decode is most of the time), then resized with sharp's lanczos3,
      // which filters out the print screen a plain scale aliases on.
      const { data, info } = await sharp(from).raw().toBuffer({ resolveWithObject: true })
      for (const side of stale) {
        await sharp(data, { raw: info })
          .resize(side, side, { fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 82, mozjpeg: true })
          .toFile(resolve(out, String(side), folder, `${n}.jpg`))
      }
    } catch (e) {
      failed.push(`${from}: ${e.message.split('\n')[0]}`)
      index[folder] = index[folder].filter((x) => x !== n) // never ask for a thumb that is not there
    }
    if (++done % 500 === 0) console.log(done)
  }
}))
writeFileSync(resolve(out, 'index.json'), JSON.stringify(index))
console.log(`done; index: ${Object.entries(index).filter(([k]) => k !== 'sides').map(([k, v]) => `${k} ${v.length}`).join(', ')}${failed.length ? `\nfailed ${failed.length}:\n${failed.slice(0, 20).join('\n')}` : ''}`)
