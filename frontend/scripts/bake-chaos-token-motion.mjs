#!/usr/bin/env node
// Bakes the motion-blurred chaos token faces the skill test's slot reel scrolls
// past (SkillTestDuel.vue). A CSS blur would be recomputed every frame; these are
// plain images swapped in, made once here and committed under src/assets so they
// ship with the app whatever the asset host is.
//
//   node scripts/bake-chaos-token-motion.mjs
//
// For each public/img/arkham/chaos-tokens/ct-<face>.png it writes
// src/assets/chaos-token-motion/ct-<face>-v.webp (fast) and -vl.webp (slowing):
// the face drawn again and again along the vertical axis, clipped back to the
// token's round edge so the outline stays a circle.
import { chromium } from 'playwright'
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'public/img/arkham/chaos-tokens')
const out = join(root, 'src/assets/chaos-token-motion')
const SIZE = 256
// Smear lengths as a share of the token's width: 'v' while the reel runs fast,
// 'vl' for the last cells before it settles.
const STRENGTHS = { v: 26 / 150, vl: 10 / 150 }

const files = (await readdir(src)).filter((f) => /^ct-[a-z0-9]+\.png$/.test(f) && f !== 'ct-blank.png')
await mkdir(out, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage()
for (const file of files) {
  const dataUrl = `data:image/png;base64,${(await readFile(join(src, file))).toString('base64')}`
  for (const [suffix, share] of Object.entries(STRENGTHS)) {
    const webp = await page.evaluate(
      async ({ dataUrl, size, r }) => {
        const img = new Image()
        img.src = dataUrl
        await img.decode()
        const c = document.createElement('canvas')
        c.width = c.height = size
        const x = c.getContext('2d')
        const n = 17
        for (let i = 0; i < n; i++) {
          const d = -r + (2 * r * i) / (n - 1)
          // Running average: each pass weighs 1/(i+1), so all passes end up equal.
          x.globalAlpha = 1 / (i + 1)
          x.drawImage(img, 0, d, size, size)
        }
        x.globalAlpha = 1
        x.globalCompositeOperation = 'destination-in'
        x.beginPath()
        x.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2)
        x.fill()
        return c.toDataURL('image/webp', 0.82)
      },
      { dataUrl, size: SIZE, r: SIZE * share },
    )
    const name = file.replace(/\.png$/, `-${suffix}.webp`)
    await writeFile(join(out, name), Buffer.from(webp.split(',')[1], 'base64'))
  }
}
await browser.close()
console.log(`baked ${files.length * 2} images into ${out}`)
