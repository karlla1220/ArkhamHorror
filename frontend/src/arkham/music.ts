/*
 * Background music: public/audio/music/<track>.m4a (see CREDITS.txt there), looped and
 * crossfaded through rainAudio's gapless loop on sfx.ts's shared context.
 *
 * The track follows the state of the scenario, never the phase: a story passage open
 * (StoryEntry) plays the story track; otherwise how far the scenario has gone (musicMood).
 * Under every track, far-off rain (rain.ogg low-passed by the build) -- the low strings,
 * the rain and the paper-and-pen effects are one palette.
 * A scenario with its own soundtrack on YouTube (scenarioMusic.ts) plays that instead,
 * track by track as the board moves (youtubeMusic.ts); the local tracks are for the rest.
 * Its own switch, "Music", in this browser.
 */
import { ref } from 'vue'
import type { Game } from '@/arkham/types/Game'
import { audioContext } from '@/arkham/sfx'
import { createRainAudio, type RainAudioInstance } from '@/arkham/rainAudio'
import { cueAfter, markUnplayable, scenarioCue, type BoardForMusic, type YoutubeCue } from '@/arkham/scenarioMusic'
import { hasHost, lastHeard, onTrackEnd, onUnplayable, playCue, setHost } from '@/arkham/youtubeMusic'

export type Mood = 'explore' | 'tense' | 'dire'
export type Track = Mood | 'story'

export const MUSIC_KEY = 'arkhamMusicDisabled'
const VOLUME = 0.22

/* How far the scenario has gone, from the agendas and acts in play: the further of the
 * two decks (agenda 1 / act 1 explore, 2 tense, 3 on dire), one step darker when the doom
 * in play is one short of the agenda's threshold. No agenda or act (a campaign interlude):
 * explore. */
export function musicMood(game: Pick<Game, 'agendas' | 'acts' | 'totalDoom'>): Mood {
  const agendas = Object.values(game.agendas)
  const stage = Math.max(1, ...agendas.map((a) => a.sequence.step), ...Object.values(game.acts).map((a) => a.sequence.number))
  const nearDoom = agendas.some((a) => a.modifiedDoomThreshold !== null && game.totalDoom >= a.modifiedDoomThreshold - 1)
  const level = Math.min(2, stage - 1 + (nearDoom ? 1 : 0))
  return (['explore', 'tense', 'dire'] as const)[level]
}

const tracks = new Map<Track, RainAudioInstance>()
let rain: RainAudioInstance | null = null
let mood: Mood | null = null
let stories = 0
// A story passage is on screen (storyMusic): read by what must not talk over one (useFrontNarration).
export const storyOpen = ref(false)
// What holds the music down now: the narration voice, an open skill test (its own bed plays).
const ducking = new Set<string>()
let board: Omit<BoardForMusic, 'story'> = { scenario: null, location: [], enemies: [], stages: [] }
let cue: YoutubeCue | null = null
// What the board last picked: an album that has played on past it goes back only when the board picks anew.
let picked: YoutubeCue | null = null
const YOUTUBE_VOLUME = 35 // of 100

function musicDisabled(): boolean {
  try {
    return localStorage.getItem(MUSIC_KEY) === 'true'
  } catch {
    return false
  }
}

function update() {
  const off = mood === null || musicDisabled()
  const pick = off || !hasHost() ? null : scenarioCue({ ...board, story: stories > 0 }, cue ?? lastHeard())
  if (pick !== picked) cue = picked = pick
  void playCue(cue, ducking.size > 0 ? YOUTUBE_VOLUME * 0.35 : YOUTUBE_VOLUME)
  const track: Track | null = off || cue ? null : stories > 0 ? 'story' : mood
  for (const [name, loop] of tracks) if (name !== track) loop.stop()
  if (!track) return rain?.stop()
  rain ??= createRainAudio({ src: '/audio/music/rain-distant.m4a', volume: 0.1, fade: 4, context: audioContext() })
  void rain?.start()
  let loop = tracks.get(track)
  if (!loop) {
    loop = createRainAudio({ src: `/audio/music/${track}.m4a`, volume: VOLUME, fade: 2.5, context: audioContext() }) ?? undefined
    if (!loop) return
    tracks.set(track, loop)
  }
  void loop.start()
  loop.setVolume(ducking.size > 0 ? VOLUME * 0.35 : VOLUME)
}

/** The game's mood (musicMood); null when the game screen closes, which stops the music. */
export function setMusicMood(next: Mood | null) {
  if (next === mood) return
  mood = next
  update()
}

/** Where the YouTube player is made (MapMusicPlayer.vue); without it the local tracks play. */
export function setMusicHost(el: HTMLElement | null) {
  setHost(el)
  update()
}

onTrackEnd((ended) => {
  cue = cueAfter(board.scenario, ended)
  update()
})
onUnplayable((video) => {
  markUnplayable(video)
  if (cue?.video === video) cue = cueAfter(board.scenario, cue)
  update()
})

/** What on the board picks a scenario soundtrack's chapter (scenarioCue). */
export function setMusicBoard(next: Omit<BoardForMusic, 'story'>) {
  if (JSON.stringify(next) === JSON.stringify(board)) return
  board = next
  update()
}

/** A story passage opened (true) or closed (false). */
export function storyMusic(open: boolean) {
  stories = Math.max(0, stories + (open ? 1 : -1))
  storyOpen.value = stories > 0
  update()
}

/** Quieter while something speaks over it: the narration voice, an open skill test. */
export function duckMusic(on: boolean, reason = 'narration') {
  if (on === ducking.has(reason)) return
  if (on) ducking.add(reason)
  else ducking.delete(reason)
  update()
}

if (typeof window !== 'undefined')
  window.addEventListener('arkham-setting-change', (event) => {
    if ((event as CustomEvent<{ key?: string }>).detail?.key === MUSIC_KEY) update()
  })
