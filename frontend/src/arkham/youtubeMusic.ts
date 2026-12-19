/*
 * The YouTube side of the background music (scenarioMusic.ts says what to play): one
 * embedded player, through the IFrame Player API, that plays a chapter of a video and loops
 * it, or a whole video and then asks for the next, with a fade between. Nothing is
 * downloaded or stored.
 *
 * The player lives in MapMusicPlayer.vue, on the map's corner, shown 16:9 at 200px high
 * (YouTube's embed rules want it seen, at least 200x200). The iframe is made inside that
 * component's host and never moved (moving an iframe reloads it); the component going
 * away ends the player. Where it was in a chapter, and the viewer's pause and volume,
 * are kept in this browser, so a reload or a new map picks the chapter up where it was.
 */
import { reactive } from 'vue'
import { sameCue, type YoutubeCue } from '@/arkham/scenarioMusic'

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
const ENDED = 0
const PLAYING = 1
const HTML5_ERROR = 5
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

let loaded: YoutubeCue | null = null // what the player holds: nowPlaying.cue once the fade to it is over
let trackEnd: (cue: YoutubeCue) => void = () => {}
let cannotPlay: (video: string) => void = () => {}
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

/** What was last heard in this browser, and where in it: a reload picks it up. */
export function lastHeard(): { video: string; start: number; t: number } | null {
  try {
    return JSON.parse(read(AT_KEY) ?? 'null')
  } catch {
    return null // unreadable: from the start
  }
}
function resumeAt(cue: YoutubeCue): number {
  const at = lastHeard()
  return at && sameCue(at, cue) && at.t >= cue.start && at.t < (cue.end ?? Infinity) - 2 ? at.t : cue.start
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
        loaded = first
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
            onStateChange: (e: { data: number }) => e.data === ENDED && ended(),
            // The player's own hiccup passes, so the track only counts as over; any other code is the video's.
            onError: (e: { data: number }) => (e.data === HTML5_ERROR ? ended() : loaded && cannotPlay(loaded.video)),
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

// The video ran out: a track hands over to the next, a mix's last chapter starts again.
function ended() {
  if (!ready || !loaded || !sameCue(loaded, nowPlaying.cue)) return
  if (loaded.end !== null) return ready.seekTo(loaded.start, true)
  write(AT_KEY, 'null') // the next time it plays, from its start
  trackEnd(loaded)
}

// Twice a second: loop the chapter at its end, and note where it is for a reload.
function tick() {
  const cue = nowPlaying.cue
  if (!cue || !ready || !sameCue(loaded, cue) || ready.getPlayerState() !== PLAYING) return
  // YouTube can take the volume back when a video starts: hold it to ours once no fade runs.
  if (!fader) ready.setVolume(Math.round(volume))
  const t = ready.getCurrentTime()
  if (cue.end !== null && t >= cue.end - 0.5) ready.seekTo(cue.start, true)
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
  loaded = null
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

/** Who says what plays after a track that has no chapter to loop. */
export function onTrackEnd(next: typeof trackEnd) {
  trackEnd = next
}
/** Who passes over a video YouTube refuses to play. */
export function onUnplayable(skip: typeof cannotPlay) {
  cannotPlay = skip
}

export const hasHost = () => host !== null

/** Plays `next` at `to` (0-100, before the viewer's own volume), fading from what plays now; null fades out and stops. */
export async function playCue(next: YoutubeCue | null, to: number) {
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
  if (!sameCue(nowPlaying.cue, next)) return
  if (fresh) return play(p)
  // By what is loaded, not by the last cue asked for: that one may still be waiting out its fade.
  if (sameCue(loaded, next)) return play(p)
  fadeTo(p, 0, () => {
    if (!sameCue(nowPlaying.cue, next)) return
    if (loaded?.video === next.video) p.seekTo(resumeAt(next), true)
    else p.loadVideoById({ videoId: next.video, startSeconds: resumeAt(next) })
    loaded = next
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
