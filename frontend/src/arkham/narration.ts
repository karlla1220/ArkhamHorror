/*
 * The narration voice: a story passage read aloud by the browser's own speech
 * synthesis (Web Speech API), in the language the page is shown in. Which voice that is
 * depends on the system (macOS and Chrome ship Korean ones). Off unless "Narration" is
 * switched on in this browser; the music ducks under it.
 */
import { duckMusic } from '@/arkham/music'

export const NARRATION_KEY = 'arkhamNarrationEnabled'

export function narrationEnabled(): boolean {
  try {
    return localStorage.getItem(NARRATION_KEY) === 'true'
  } catch {
    return false
  }
}

/** Reads `text` aloud, cutting off whatever was being read. */
export function speak(text: string, lang: string) {
  const synth = window.speechSynthesis
  if (!synth || !text.trim()) return
  synth.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = 0.95
  utterance.onstart = () => duckMusic(true)
  utterance.onend = utterance.onerror = () => duckMusic(false)
  synth.speak(utterance)
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel()
  duckMusic(false)
}
