/*
 * Background music: public/audio/music/<track>.m4a (CC0, see CREDITS.txt there), looped
 * and crossfaded through rainAudio's gapless loop on sfx.ts's shared context.
 *
 * The track follows what is on screen, which follows the backend's state: a story
 * passage open (StoryEntry), else the phase -- mythos and enemy tense, the rest quiet.
 * Its own switch, "Music", in this browser.
 */
import type { Phase } from '@/arkham/types/Phase'
import { audioContext } from '@/arkham/sfx'
import { createRainAudio, type RainAudioInstance } from '@/arkham/rainAudio'

export type Track = 'explore' | 'tense' | 'story'

export const MUSIC_KEY = 'arkhamMusicDisabled'
const VOLUME = 0.22

const tracks = new Map<Track, RainAudioInstance>()
let phase: Phase | null = null
let stories = 0
let ducked = false

function musicDisabled(): boolean {
  try {
    return localStorage.getItem(MUSIC_KEY) === 'true'
  } catch {
    return false
  }
}

function wanted(): Track | null {
  if (phase === null || musicDisabled()) return null
  if (stories > 0) return 'story'
  return phase === 'MythosPhase' || phase === 'EnemyPhase' ? 'tense' : 'explore'
}

function update() {
  const track = wanted()
  for (const [name, loop] of tracks) if (name !== track) loop.stop()
  if (!track) return
  let loop = tracks.get(track)
  if (!loop) {
    loop = createRainAudio({ src: `/audio/music/${track}.m4a`, volume: VOLUME, fade: 2.5, context: audioContext() }) ?? undefined
    if (!loop) return
    tracks.set(track, loop)
  }
  void loop.start()
  loop.setVolume(ducked ? VOLUME * 0.35 : VOLUME)
}

/** The game's phase; null when the game screen closes, which stops the music. */
export function setMusicPhase(p: Phase | null) {
  phase = p
  update()
}

/** A story passage opened (true) or closed (false). */
export function storyMusic(open: boolean) {
  stories = Math.max(0, stories + (open ? 1 : -1))
  update()
}

/** Quieter under the narration voice. */
export function duckMusic(on: boolean) {
  ducked = on
  update()
}

window.addEventListener('arkham-setting-change', (event) => {
  if ((event as CustomEvent<{ key?: string }>).detail?.key === MUSIC_KEY) update()
})
