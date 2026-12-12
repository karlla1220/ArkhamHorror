/*
 * The YouTube side of the background music (scenarioMusic.ts says what to play): one
 * embedded player, through the IFrame Player API, that plays a chapter of a video,
 * loops it, and fades between chapters. Nothing is downloaded or stored.
 *
 * The player sits on the map itself, in its bottom-left corner (setSlot: Scenario.vue's
 * map container), with the chapter's name and the artist's credit: YouTube's embed rules
 * want the player shown, at least 200x200. It is made inside the map and never moved
 * (moving an iframe reloads it); with no map on screen there is no player.
 */
import type { YoutubeCue } from '@/arkham/scenarioMusic'

interface YTPlayer {
  loadVideoById(o: { videoId: string; startSeconds: number }): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  playVideo(): void
  pauseVideo(): void
  setVolume(v: number): void
  getCurrentTime(): number
  getPlayerState(): number
}
type YTNamespace = { Player: new (el: HTMLElement, o: object) => YTPlayer }
type WindowWithYT = Window & { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }

const FADE_MS = 1500
const PLAYING = 1

let api: Promise<YTNamespace> | null = null
let player: Promise<YTPlayer> | null = null
let ready: YTPlayer | null = null // the player once made, for the timers and the click retry
let slot: HTMLElement | null = null
let dock: HTMLElement | null = null
let caption: HTMLElement | null = null
let cue: YoutubeCue | null = null
let volume = 0 // what the player is at now, 0-100
let target = 0
let fader: ReturnType<typeof setInterval> | null = null
let looper: ReturnType<typeof setInterval> | null = null

function loadApi(): Promise<YTNamespace> {
  const w = window as WindowWithYT
  api ??= new Promise((resolve) => {
    if (w.YT?.Player) return resolve(w.YT)
    w.onYouTubeIframeAPIReady = () => resolve(w.YT!)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    document.head.appendChild(script)
  })
  return api
}

function makeDock() {
  dock = document.createElement('div')
  dock.className = 'yt-music-dock'
  dock.innerHTML =
    '<div class="yt-music-dock__player"></div><div class="yt-music-dock__caption"></div>' +
    '<a class="yt-music-dock__credit" href="https://www.youtube.com/@niamornorac" target="_blank" rel="noopener">♪ Romain Giovanni</a>'
  caption = dock.querySelector('.yt-music-dock__caption')
  slot!.appendChild(dock)
  return dock.querySelector<HTMLElement>('.yt-music-dock__player')!
}

function getPlayer(first: YoutubeCue): Promise<YTPlayer> {
  player ??= loadApi().then(
    (YT) =>
      new Promise<YTPlayer>((resolve) => {
        const p = new YT.Player(makeDock(), {
          width: 200,
          height: 200,
          videoId: first.video,
          playerVars: { start: first.start, autoplay: 1, controls: 0, playsinline: 1, rel: 0, disablekb: 1 },
          events: { onReady: () => (p.setVolume(0), p.playVideo(), (ready = p), resolve(p)) },
        })
      }),
  )
  return player
}

// Volume toward `target` over FADE_MS; `then` runs once it is there.
function fadeTo(p: YTPlayer, to: number, then?: () => void) {
  target = to
  if (fader) clearInterval(fader)
  const step = Math.max(1, Math.abs(to - volume) / (FADE_MS / 50))
  fader = setInterval(() => {
    volume = volume < target ? Math.min(target, volume + step) : Math.max(target, volume - step)
    p.setVolume(Math.round(volume))
    if (volume === target) {
      clearInterval(fader!)
      fader = null
      then?.()
    }
  }, 50)
}

// The chapter loops: near its end, back to its start.
function watchLoop() {
  looper ??= setInterval(() => {
    if (cue && ready?.getPlayerState() === PLAYING && ready.getCurrentTime() >= cue.end - 0.5) ready.seekTo(cue.start, true)
  }, 500)
}

// Autoplay with sound waits for a click on the page: retry on the next one.
let waking = false
function wakeOnGesture() {
  if (waking) return
  waking = true
  const wake = () => {
    if (cue && ready && ready.getPlayerState() !== PLAYING) ready.playVideo()
  }
  window.addEventListener('pointerdown', wake, { capture: true })
  window.addEventListener('keydown', wake, { capture: true })
}

function teardown() {
  if (fader) clearInterval(fader)
  if (looper) clearInterval(looper)
  fader = looper = null
  dock?.remove()
  dock = caption = null
  player = null
  ready = null
  cue = null
  volume = 0
}

/** The map the player lives on; null when it leaves the screen, which ends the player. */
export function setSlot(el: HTMLElement | null) {
  if (el === slot) return
  teardown()
  slot = el
}

export const hasSlot = () => slot !== null

/** Plays `next` at `level` (0-100), fading from what plays now; null fades out and stops. */
export async function playCue(next: YoutubeCue | null, level: number) {
  const before = cue
  cue = next
  if (!next) {
    if (!player) return
    const p = await player
    fadeTo(p, 0, () => {
      if (!cue) {
        p.pauseVideo()
        teardown() // the dock and its iframe go: a new player next time
      }
    })
    return
  }
  if (!slot) return
  const fresh = !player
  const p = await getPlayer(next)
  if (cue !== next) return
  if (caption) caption.textContent = next.title
  if (fresh) {
    watchLoop()
    wakeOnGesture()
    return fadeTo(p, level)
  }
  if (before && before.video === next.video && before.start === next.start) return fadeTo(p, level)
  fadeTo(p, 0, () => {
    if (cue !== next) return
    if (before?.video === next.video) p.seekTo(next.start, true)
    else p.loadVideoById({ videoId: next.video, startSeconds: next.start })
    p.playVideo()
    fadeTo(p, level)
  })
}
