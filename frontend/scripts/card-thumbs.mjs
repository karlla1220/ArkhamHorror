#!/usr/bin/env node
// Card thumbnails for the places the board draws a card small (HUD tiles, the map's location
// and enemy art): a 600 px jpg decodes several times faster than the 1050 px avif it is cut from, and a
// card drawn at a few sizes is decoded again at each. Card images are not in git, so neither
// are these: run it where the images are, and serve its output at /img/arkham/thumbs/.
//   node scripts/card-thumbs.mjs
//   CARDS_DIR=… KO_CARDS_DIR=… THUMBS_DIR=… node scripts/card-thumbs.mjs   (the Mac mini deploy)
// Incremental: a thumb newer than its source is kept. Writes index.json, the cards that have a
// thumb ({ "cards": [...], "ko/cards": [...] }); the frontend asks only for those (thumbOf).
// Uses the harness's Playwright Chromium (npm install --no-save --prefix harness playwright@1.65.2).
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { chromium } = createRequire(resolve(root, 'harness/package.json'))('playwright')
const img = resolve(root, 'public/img/arkham')
const sources = { cards: process.env.CARDS_DIR ?? resolve(img, 'cards'), 'ko/cards': process.env.KO_CARDS_DIR ?? resolve(img, 'ko/cards') }
const out = process.env.THUMBS_DIR ?? resolve(img, 'thumbs')
const SIDE = 600 // longest side: a HUD tile draws a card up to ~290 CSS px tall, at 2x

const jobs = []
const index = {}
for (const [folder, dir] of Object.entries(sources)) {
  if (!existsSync(dir)) { console.log(`skip ${folder}: no ${dir}`); continue }
  mkdirSync(resolve(out, folder), { recursive: true })
  // The frontend asks for cards/<art>.avif; a thumb is made for each of those.
  const names = readdirSync(dir).filter((f) => f.endsWith('.avif')).map((f) => f.slice(0, -5))
  index[folder] = names.sort()
  for (const n of names) {
    const from = resolve(dir, `${n}.avif`), to = resolve(out, folder, `${n}.jpg`)
    if (!existsSync(to) || statSync(to).mtimeMs < statSync(from).mtimeMs) jobs.push([folder, n, from, to])
  }
}
console.log(`${jobs.length} to make`)

const browser = await chromium.launch()
const shrink = async (page, from) =>
  page.evaluate(async ({ url, side }) => {
    const bm = await createImageBitmap(await (await fetch(url)).blob())
    const scale = Math.min(1, side / Math.max(bm.width, bm.height))
    const c = new OffscreenCanvas(Math.round(bm.width * scale), Math.round(bm.height * scale))
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(bm, 0, 0, c.width, c.height)
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.82 })
    return [...new Uint8Array(await blob.arrayBuffer())]
  }, { url: `data:image/avif;base64,${readFileSync(from).toString('base64')}`, side: SIDE })

let done = 0
const failed = []
await Promise.all(Array.from({ length: 6 }, async () => {
  const page = await browser.newPage()
  while (jobs.length) {
    const [folder, n, from, to] = jobs.pop()
    try {
      writeFileSync(to, Buffer.from(await shrink(page, from)))
    } catch (e) {
      failed.push(`${from}: ${e.message.split('\n')[0]}`)
      index[folder] = index[folder].filter((x) => x !== n) // never ask for a thumb that is not there
    }
    if (++done % 500 === 0) console.log(done)
  }
}))
await browser.close()
writeFileSync(resolve(out, 'index.json'), JSON.stringify(index))
console.log(`done; index: ${Object.entries(index).map(([k, v]) => `${k} ${v.length}`).join(', ')}${failed.length ? `\nfailed ${failed.length}:\n${failed.slice(0, 20).join('\n')}` : ''}`)
