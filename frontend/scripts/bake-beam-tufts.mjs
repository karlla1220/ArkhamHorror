#!/usr/bin/env node
// Bakes the dust tufts a skill-test beam is made of (skillTestBeam.ts): eight small
// sprites per palette, each a cluster of dots, four-point sparkles, short streaks along
// the flow and a plain or S-shaped filament over a faint haze, in three tones plus a
// bright core. Drawn from a fixed seed and committed under src/assets, so the app ships
// the same sixteen images instead of drawing them in the page.
//
//   node scripts/bake-beam-tufts.mjs
//
// Gold (a + or 0): warm ivory through sun gold to amber, a hue that moves and not only
// a lightness, so it reads as holy light rather than yellow. Red (a −): three reds far
// enough apart to read as three. Writes one sheet, src/assets/beam-tufts.png: a row per
// palette (gold, then red), a 96×48 cell per sprite.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/assets/beam-tufts.png')
const PER_PALETTE = 8

const browser = await chromium.launch()
const page = await browser.newPage()
const sheet = await page.evaluate((per) => {
  const PAL = {
    gold: { tones: [['#fff3d1', 0.3], ['#f5c542', 0.42], ['#e08a2c', 0.28]], core: '#ffffff', haze: '255,226,150', glow: '#f7d26a' },
    red: { tones: [['#f0644c', 0.3], ['#b3302f', 0.4], ['#4e080d', 0.3]], core: '#ffc2b5', haze: '179,48,47', glow: '#b3302f' },
  }
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5
  const tone = (pal) => {
    let x = rnd()
    for (const [c, w] of pal.tones) if ((x -= w) <= 0) return c
    return pal.tones[1][0]
  }
  const draw = (k, pal) => {
    const W = 96
    const H = 48
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d')
    g.globalCompositeOperation = 'lighter'
    const long = k % 4 === 1 || k % 4 === 3
    const sx = long ? 0.38 : 0.24
    const sy = long ? 0.14 : 0.26
    g.save()
    g.translate(W / 2, H / 2)
    g.scale(long ? 1.6 : 1.1, 1)
    const haze = g.createRadialGradient(0, 0, 0, 0, 0, H / 2)
    haze.addColorStop(0, `rgba(${pal.haze},${0.14 + rnd() * 0.14})`)
    haze.addColorStop(1, `rgba(${pal.haze},0)`)
    g.fillStyle = haze
    g.fillRect(-W, -H, W * 2, H * 2)
    g.restore()
    const n = 8 + ((k * 7) % 15)
    for (let i = 0; i < n; i++) {
      const x = W / 2 + gauss() * W * sx
      const y = H / 2 + gauss() * H * sy
      const kind = rnd()
      g.shadowBlur = 3 + rnd() * 3
      g.shadowColor = pal.glow
      if (kind < 0.62) {
        const r = 0.7 + rnd() ** 3 * 2.4
        g.fillStyle = tone(pal)
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
      } else if (kind < 0.8) {
        const r = 2 + rnd() * 3.5
        const w = r * 0.22
        g.fillStyle = rnd() < 0.5 ? pal.core : tone(pal)
        g.beginPath()
        g.moveTo(x, y - r)
        g.lineTo(x + w, y - w)
        g.lineTo(x + r, y)
        g.lineTo(x + w, y + w)
        g.lineTo(x, y + r)
        g.lineTo(x - w, y + w)
        g.lineTo(x - r, y)
        g.lineTo(x - w, y - w)
        g.closePath()
        g.fill()
      } else {
        const L = 3 + rnd() * 7
        g.strokeStyle = tone(pal)
        g.lineWidth = 0.7 + rnd() * 0.8
        g.lineCap = 'round'
        g.beginPath()
        g.moveTo(x - L / 2, y + gauss())
        g.lineTo(x + L / 2, y + gauss())
        g.stroke()
      }
    }
    for (let i = 0; i < 1 + (k % 3 === 0 ? 1 : 0); i++) {
      g.shadowBlur = 6
      g.fillStyle = pal.core
      g.beginPath()
      g.arc(W / 2 + gauss() * W * 0.12, H / 2 + gauss() * H * 0.1, 1.2 + rnd(), 0, Math.PI * 2)
      g.fill()
    }
    const filaments = [1, 2, 0, 3, 1, 2, 1, 0][k % 8]
    for (let i = 0; i < filaments; i++) {
      const x0 = W * (0.08 + rnd() * 0.25)
      const y0 = H * (0.3 + rnd() * 0.4)
      const x1 = W * (0.62 + rnd() * 0.3)
      const y1 = H * (0.3 + rnd() * 0.4)
      const grad = g.createLinearGradient(x0, y0, x1, y1)
      const lit = tone(pal)
      grad.addColorStop(0, 'rgba(0,0,0,0)')
      grad.addColorStop(0.45, rnd() < 0.5 ? pal.core : lit)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      g.shadowBlur = 2
      g.strokeStyle = grad
      g.lineWidth = 0.6 + rnd() * 0.8
      g.beginPath()
      g.moveTo(x0, y0)
      if (rnd() < 0.5) g.quadraticCurveTo(W / 2 + gauss() * 10, H / 2 + gauss() * 20, x1, y1)
      else g.bezierCurveTo(W * 0.4, y0 - 12 - rnd() * 10, W * 0.6, y1 + 12 + rnd() * 10, x1, y1)
      g.stroke()
    }
    return c
  }
  // Drawn in this order (all gold, then all red): the seed runs through them in turn.
  const rows = [PAL.gold, PAL.red].map((pal) => Array.from({ length: per }, (_, k) => draw(k, pal)))
  const sheet = document.createElement('canvas')
  sheet.width = 96 * per
  sheet.height = 48 * rows.length
  const g = sheet.getContext('2d')
  rows.forEach((row, r) => row.forEach((c, k) => g.drawImage(c, k * 96, r * 48)))
  return sheet.toDataURL()
}, PER_PALETTE)
await writeFile(out, Buffer.from(sheet.split(',')[1], 'base64'))
await browser.close()
console.log(`baked ${PER_PALETTE * 2} tufts into ${out}`)
