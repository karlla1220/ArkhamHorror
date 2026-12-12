/*
 * Background music: public/audio/music/<track>.m4a (see CREDITS.txt there), looped and
 * crossfaded through rainAudio's gapless loop on sfx.ts's shared context.
 *
 * The track follows the state of the scenario, never the phase: a story passage open
 * (StoryEntry) plays the story track; otherwise how far the scenario has gone (musicMood).
 * Under every track, far-off rain (rain.ogg low-passed by the build) -- the low strings,
 * the rain and the paper-and-pen effects are one palette.
 * Its own switch, "Music", in this browser.
 */
import type { Game } from '@/arkham/types/Game'
import { audioContext } from '@/arkham/sfx'
import { createRainAudio, type RainAudioInstance } from '@/arkham/rainAudio'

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
let ducked = false

function musicDisabled(): boolean {
  try {
    return localStorage.getItem(MUSIC_KEY) === 'true'
  } catch {
    return false
  }
}

function update() {
  const track: Track | null = mood === null || musicDisabled() ? null : stories > 0 ? 'story' : mood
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
  loop.setVolume(ducked ? VOLUME * 0.35 : VOLUME)
}

/** The game's mood (musicMood); null when the game screen closes, which stops the music. */
export function setMusicMood(next: Mood | null) {
  if (next === mood) return
  mood = next
  update()
}

/** A story passage opened (true) or closed (false). */
export function storyMusic(open: boolean) {
  stories = Math.max(0, stories + (open ? 1 : -1))
  update()
}

/** Quieter under the narration voice. */
export function duckMusic(on: boolean) {
  if (on === ducked) return
  ducked = on
  update()
}

if (typeof window !== 'undefined')
  window.addEventListener('arkham-setting-change', (event) => {
    if ((event as CustomEvent<{ key?: string }>).detail?.key === MUSIC_KEY) update()
  })
