import './tokenReel.css'
import { playSfx } from '@/arkham/sfx'
import { chaosTokenImage, type TokenFace } from '@/arkham/types/ChaosToken'
import { motionTokenImage, reelFaces, reelPosition, REEL_TRAVEL, type BagFace } from '@/arkham/skillTestPlayback'

/* The slot reel a chaos token arrives by: the skill test's (SkillTestDuel) and, outside a test,
 * the playback's (TokenReelRow). `el` is the token's round, holding a `.st-disc__strip` while it
 * turns and a `.st-disc__ring`. */

/* The cells scroll up, smeared while fast, sharp for the last four, slowing on a quadratic
 * curve, overshooting a little and settling back. Several reels start together and stop left
 * to right. */
const STOP_GAP = 300

export interface Reel {
  face: TokenFace
  bag: readonly BagFace[]
  order: number
  // A later reveal of the same run: a short spin.
  again: boolean
  // Whether what spins it is still there.
  live: () => boolean
}

export async function rollReel(el: HTMLElement, { face: target, bag, order, again, live }: Reel): Promise<void> {
  const strip = el.querySelector<HTMLElement>('.st-disc__strip')
  if (!strip) return
  const passing = again ? 8 : 21 + order * 3
  const faces = reelFaces(bag, passing, target)
  const after = reelFaces(bag, 1, target)[0]
  const n = faces.length
  strip.replaceChildren(
    ...[...faces, after].map((face, j) => {
      const img = document.createElement('img')
      const smeared = j < n - 4 ? motionTokenImage(face, j < n - 8 ? 'v' : 'vl') : null
      img.src = smeared ?? chaosTokenImage(face)
      img.alt = ''
      img.draggable = false
      return img
    }),
  )
  // One extra cell follows the landed face. Percentages stay aligned if the row resizes.
  const cell = 100 / (n + 1)
  const dist = (n - 1) * cell
  const frames: Keyframe[] = []
  for (let j = 0; j <= 24; j++) {
    const offset = (j / 24) * REEL_TRAVEL
    frames.push({ offset, transform: `translateY(${-cell * reelPosition(offset, passing)}%)` })
  }
  frames.push(
    { offset: 0.95, transform: `translateY(${-dist - cell * 0.08}%)` },
    { offset: 1, transform: `translateY(${-dist}%)` },
  )
  const ms = again ? 1000 : 2100 + order * STOP_GAP
  const roll = strip.animate(frames, { duration: ms, easing: 'linear', fill: 'forwards' })
  // Together the reels share one ratchet. Read the painted strip's timeline:
  // a dropped frame skips teeth instead of playing a backlog of clicks.
  let last = 0
  let frame = 0
  function tick() {
    if (!live() || !strip?.isConnected) return
    const tooth = Math.round(reelPosition(Number(roll.currentTime) / ms, passing))
    if (tooth > last) {
      last = tooth
      const progress = tooth / passing
      playSfx('reelTick', { rate: 1.13 - 0.32 * progress, gain: 0.58 + 0.42 * progress })
    }
    if (tooth < passing) frame = requestAnimationFrame(tick)
  }
  if (order === 0) frame = requestAnimationFrame(tick)
  await roll.finished.catch(() => undefined)
  cancelAnimationFrame(frame)
}

// The stop: the token lands (1.14 -> 0.96 -> 1), a ring spreads, sparks fly.
export async function landReel(el: HTMLElement): Promise<void> {
  playSfx('reelStop')
  const r = el.getBoundingClientRect()
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const rad = r.width / 2
  el.animate([{ transform: 'scale(1.14)' }, { transform: 'scale(.96)', offset: 0.55 }, { transform: 'none' }], {
    duration: 240,
    easing: 'ease-out',
  })
  const spread = { duration: 380, easing: 'cubic-bezier(.2,.7,.2,1)' }
  el.querySelector('.st-disc__ring')?.animate([{ opacity: 1, transform: 'scale(.92)' }, { opacity: 0, transform: 'scale(1.42)' }], spread)
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * Math.PI * 2
    const d = (34 * rad) / 60
    const spark = document.createElement('div')
    spark.className = 'st-fx-spark'
    spark.style.left = `${cx + Math.cos(a) * (rad + 3)}px`
    spark.style.top = `${cy + Math.sin(a) * (rad + 3)}px`
    document.body.appendChild(spark)
    spark
      .animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(.3)`, opacity: 0 }], {
        duration: 360,
        easing: 'ease-out',
        fill: 'forwards',
      })
      .finished.catch(() => undefined)
      .then(() => spark.remove())
  }
  await new Promise((done) => setTimeout(done, 380))
}
