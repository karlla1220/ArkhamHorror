#!/usr/bin/env node
// Builds public/img/arkham/web/: web-sized copies of images the board draws far smaller than
// their originals (a 2000 px icon drawn at 12 px is decoded at full size, 16 MB of bitmap, and
// scaled again whenever its drawn size changes), and the paper noise baked once instead of
// rasterising an SVG turbulence filter on every repaint. Originals stay as they are (shared
// with upstream). Run after changing a source or a size below; the output is committed.
//   node scripts/web-assets.mjs
// Uses the harness's Playwright Chromium (npm install --no-save --prefix harness playwright@1.65.2).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { chromium } = createRequire(resolve(root, 'harness/package.json'))('playwright')
const src = (p) => resolve(root, 'public/img/arkham', p)
const out = (p) => resolve(root, 'public/img/arkham/web', p)

// [source, output, longest side in px, type]. Sizes: about 3x the largest drawn CSS size, so a
// 2x screen still gets more pixels than it draws.
const jobs = [
  ['icons/clue-token.png', 'icons/clue-token.webp', 64, 'image/webp'],
  ['icons/health-icon.png', 'icons/health-icon.webp', 144, 'image/webp'],
  ['icons/horror-icon.png', 'icons/horror-icon.webp', 144, 'image/webp'],
  ...['hand', 'arcane', 'ally', 'body', 'accessory', 'tarot', 'head', 'double-hand', 'double-arcane'].map((s) => [`slots/${s}.png`, `slots/${s}.webp`, 64, 'image/webp']),
  // deck stacks: drawn up to ~100 px wide
  ['backs/back_player.jpg', 'backs/back_player.jpg', 360, 'image/jpeg'],
  ['backs/back_encounter.jpg', 'backs/back_encounter.jpg', 360, 'image/jpeg'],
  // portraits in the turn indicator, the map's investigator minis, peer marks: up to ~70 px tall
  ...readdirSync(src('portraits')).filter((f) => f.endsWith('.jpg')).map((f) => [`portraits/${f}`, `portraits/${f}`, 240, 'image/jpeg']),
]

// The paper of wide tiles (tokens.css --paper-grain / --paper-stains): baked at 2x, served with
// image-set(… 2x) so it keeps its CSS size.
// The filter region is the tile itself: by default it reaches 10% past each edge, and
// stitchTiles then repeats at that larger size, so the tiles met at a visible seam.
const turbulence = (w, h, freq, seed, matrix) =>
  `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='4' seed='${seed}' stitchTiles='stitch'/><feColorMatrix values='${matrix}'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`
const papers = [
  ['paper/grain.webp', turbulence(160, 160, '0.85', 14, '0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0 0.1  0 0 0 0.7 -0.28'), 160, 160],
  ['paper/stains.webp', turbulence(480, 160, '0.0125 0.0375', 3, '0 0 0 0 0.42  0 0 0 0 0.25  0 0 0 0 0.08  0 0 0 1.3 -0.55'), 480, 160],
]

const browser = await chromium.launch()
const page = await browser.newPage()
const mime = (p) => (p.endsWith('.png') ? 'image/png' : p.endsWith('.webp') ? 'image/webp' : 'image/jpeg')
const save = (p, dataUrl) => {
  mkdirSync(dirname(out(p)), { recursive: true })
  writeFileSync(out(p), Buffer.from(dataUrl.split(',')[1], 'base64'))
}

for (const [from, to, side, type] of jobs) {
  const url = `data:${mime(from)};base64,${readFileSync(src(from)).toString('base64')}`
  save(to, await page.evaluate(async ({ url, side, type }) => {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
    // Halve step by step: one big downscale in a canvas skips pixels and aliases.
    let cur = img, cw = img.naturalWidth, ch = img.naturalHeight
    while (cw / 2 >= w) {
      const c = new OffscreenCanvas((cw = Math.round(cw / 2)), (ch = Math.round(ch / 2)))
      const g = c.getContext('2d')
      g.imageSmoothingQuality = 'high'
      g.drawImage(cur, 0, 0, cw, ch)
      cur = c
    }
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(cur, 0, 0, w, h)
    return c.toDataURL(type, 0.86)
  }, { url, side, type }))
}

for (const [to, svg, w, h] of papers) {
  save(to, await page.evaluate(async ({ svg, w, h }) => {
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await img.decode()
    const c = document.createElement('canvas')
    c.width = w * 2
    c.height = h * 2
    c.getContext('2d').drawImage(img, 0, 0, w * 2, h * 2)
    return c.toDataURL('image/webp', 0.9)
  }, { svg, w, h }))
}

await browser.close()
console.log(`${jobs.length + papers.length} files in public/img/arkham/web/`)
