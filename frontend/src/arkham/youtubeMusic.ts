/*
 * The YouTube side of the background music (scenarioMusic.ts says what to play): one
 * embedded player, through the IFrame Player API, that plays a chapter of a video,
 * loops it, and fades between chapters. Nothing is downloaded or stored.
 *
 * The player lives in MapMusicPlayer.vue, on the map's corner, shown 16:9 at 200px high
 * (YouTube's embed rules want it seen, at least 200x200). The iframe is made inside that
 * component's host and never moved (moving an iframe reloads it); the component going
 * away ends the player. Where it was in a chapter, and the viewer's pause and volume,
 * are kept in this browser, so a reload or a new map picks the chapter up where it was.
 */
import { reactive } from 'vue'
import type { YoutubeCue } from '@/arkham/scenarioMusic'

interface YTPlayer {
  loadVideoById(o: { videoId: string; startSeconds: number }): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  playVideo(): void
  pauseVideo(): void
  setVolume(v: number): void
  getCurrentTime(): number
  getPlayerState(): number
  destroy(): void
}
type YTNamespace = { Player: new (el: HTMLElement, o: object) => YTPlayer }
type WindowWithYT = Window & { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }

const FADE_MS = 1500
const PLAYING = 1
const PAUSED_KEY = 'arkhamMusicPaused'
const VOLUME_KEY = 'arkhamMusicVolume'
const AT_KEY = 'arkhamMusicAt'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private window: kept for this page only */
  }
}

/** What the player shows (MapMusicPlayer.vue). */
export const nowPlaying = reactive({
  cue: null as YoutubeCue | null,
  paused: read(PAUSED_KEY) === 'true',
  /** The viewer's own level, 0-100, on top of music.ts's. */
  volume: Number(read(VOLUME_KEY) ?? 100),
})

let api: Promise<YTNamespace> | null = null
let player: Promise<YTPlayer> | null = null
let ready: YTPlayer | null = null
let host: HTMLElement | null = null
let level = 0 // music.ts's level, 0-100 (lower under the narration)
let volume = 0 // what the player is at now
let target = 0
let fader: ReturnType<typeof setInterval> | null = null
let ticker: ReturnType<typeof setInterval> | null = null

// One chapter whatever object carries it (music.ts makes a new one on every board change).
const same = (a: YoutubeCue | null, b: YoutubeCue | null) => !!a && !!b && a.video === b.video && a.start === b.start
const audible = () => Math.round((level * nowPlaying.volume) / 100)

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

// Where the chapter was last heard in this browser, if it is this chapter.
function resumeAt(cue: YoutubeCue): number {
  try {
    const at = JSON.parse(read(AT_KEY) ?? 'null') as { video: string; start: number; t: number } | null
    if (at && at.video === cue.video && at.start === cue.start && at.t >= cue.start && at.t < cue.end - 2) return at.t
  } catch {
    /* unreadable: from the chapter's start */
  }
  return cue.start
}

function getPlayer(first: YoutubeCue): Promise<YTPlayer> {
  player ??= loadApi().then(
    (YT) =>
      new Promise<YTPlayer>((resolve) => {
        /* Our own iframe, inside the component's host (which stays as Vue made it), that the API
         * takes over: its `allow` list is ours. The embed asks for compute-pressure, and without
         * it every page logs a permissions-policy error (which also fails the e2e harness). */
        const params = new URLSearchParams({
          enablejsapi: '1',
          origin: location.origin,
          start: String(Math.floor(resumeAt(first))),
          autoplay: nowPlaying.paused ? '0' : '1',
          controls: '0',
          playsinline: '1',
          rel: '0',
          disablekb: '1',
          iv_load_policy: '3',
        })
        const frame = document.createElement('iframe')
        frame.src = `https://www.youtube.com/embed/${first.video}?${params}`
        frame.allow = 'autoplay; encrypted-media; picture-in-picture; compute-pressure'
        frame.title = 'YouTube'
        host!.replaceChildren(frame)
        const p = new YT.Player(frame, {
          events: {
            onReady: () => {
              p.setVolume(0)
              volume = 0
              ready = p
              ticker ??= setInterval(tick, 500)
              wakeOnGesture()
              resolve(p)
            },
          },
        })
      }),
  )
  return player
}

// Volume toward `to` over FADE_MS; `then` runs once it is there.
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

// Twice a second: loop the chapter at its end, and note where it is for a reload.
function tick() {
  const cue = nowPlaying.cue
  if (!cue || !ready || ready.getPlayerState() !== PLAYING) return
  // YouTube can take the volume back when a video starts: hold it to ours once no fade runs.
  if (!fader) ready.setVolume(Math.round(volume))
  const t = ready.getCurrentTime()
  if (t >= cue.end - 0.5) ready.seekTo(cue.start, true)
  else write(AT_KEY, JSON.stringify({ video: cue.video, start: cue.start, t }))
}

function play(p: YTPlayer) {
  if (nowPlaying.paused) return p.pauseVideo()
  p.playVideo()
  fadeTo(p, audible())
}

function teardown() {
  if (fader) clearInterval(fader)
  if (ticker) clearInterval(ticker)
  fader = ticker = null
  try {
    ready?.destroy()
  } catch {
    /* already gone with its iframe */
  }
  host?.replaceChildren()
  player = null
  ready = null
  volume = 0
}

// Autoplay with sound waits for a click on the page: the next one starts it.
let waking = false
function wakeOnGesture() {
  if (waking) return
  waking = true
  const wake = () => {
    if (nowPlaying.cue && !nowPlaying.paused && ready && ready.getPlayerState() !== PLAYING) play(ready)
  }
  window.addEventListener('pointerdown', wake, { capture: true })
  window.addEventListener('keydown', wake, { capture: true })
}

/** The element the player is made in (MapMusicPlayer.vue); null when it leaves, which ends the player. */
export function setHost(el: HTMLElement | null) {
  if (el === host) return
  teardown()
  host = el
}

export const hasHost = () => host !== null

/** Plays `next` at `to` (0-100, before the viewer's own volume), fading from what plays now; null fades out and stops. */
export async function playCue(next: YoutubeCue | null, to: number) {
  const before = nowPlaying.cue
  nowPlaying.cue = next
  level = to
  if (!next || !host) {
    if (ready) {
      const p = ready
      fadeTo(p, 0, () => nowPlaying.cue === null && p.pauseVideo())
    }
    return
  }
  const fresh = !player
  const p = await getPlayer(next)
  if (!same(nowPlaying.cue, next)) return
  if (fresh) return play(p)
  if (same(before, next)) {
    if (!nowPlaying.paused) fadeTo(p, audible())
    return
  }
  fadeTo(p, 0, () => {
    if (!same(nowPlaying.cue, next)) return
    if (before?.video === next.video) p.seekTo(resumeAt(next), true)
    else p.loadVideoById({ videoId: next.video, startSeconds: resumeAt(next) })
    play(p)
  })
}

/** The viewer pauses or resumes; kept in this browser. */
export function togglePause() {
  nowPlaying.paused = !nowPlaying.paused
  write(PAUSED_KEY, String(nowPlaying.paused))
  const p = ready
  if (!p) return
  if (nowPlaying.paused) fadeTo(p, 0, () => nowPlaying.paused && p.pauseVideo())
  else play(p)
}

/** The viewer's own volume, 0-100; kept in this browser. */
export function setUserVolume(v: number) {
  nowPlaying.volume = Math.max(0, Math.min(100, v))
  write(VOLUME_KEY, String(nowPlaying.volume))
  if (ready && !nowPlaying.paused) fadeTo(ready, audible())
}
