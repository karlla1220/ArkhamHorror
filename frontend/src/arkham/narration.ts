/*
 * The narration voice: a story passage read aloud as it is shown. Off unless
 * "Narration" is switched on in this browser; the music ducks under it.
 *
 * Korean is read by our TTS server (Qwen3-TTS, voice "sohee") through the site's
 * /tts relay (ko/macmini/nginx: signed-in players only, each phrase generated once and
 * cached, so every seat gets the same audio and the GPU says it once). The passage goes
 * a few sentences at a time, in order, the next fetched while one plays: the first words
 * come in about a second. If the server fails, the passage is just not read -- its text
 * is on the screen. Other languages use the browser's own speech synthesis.
 */
import { duckMusic } from '@/arkham/music'
import { audioContext } from '@/arkham/sfx'
import { getToken } from '@/authToken'

export const NARRATION_KEY = 'arkhamNarrationEnabled'

// What every seat sends for the same phrase must be byte-identical: it is the cache key.
const VOICE = { model: 'qwen3-tts', voice: 'sohee', language: 'Korean', instructions: '차분하고 낮은 목소리로, 공포 소설을 낭독하듯', response_format: 'pcm', stream_format: 'audio' }
const SAMPLE_RATE = 24000 // 16-bit signed LE mono PCM
const MAX_CHARS = 150

export function narrationEnabled(): boolean {
  try {
    return localStorage.getItem(NARRATION_KEY) === 'true'
  } catch {
    return false
  }
}

/* The passage cut into phrases of one to three whole sentences, at most MAX_CHARS unless
 * one sentence is longer. The first is one sentence alone, so the voice starts soonest. */
export function phrases(text: string): string[] {
  const sentences = text
    .replace(/[-]/g, '') // icon-font glyphs (tokens, skill icons) have no reading
    .split(/(?<=[.!?。…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s))
  const out: string[][] = []
  for (const s of sentences) {
    const last = out[out.length - 1]
    if (out.length > 1 && last.length < 3 && [...last, s].join(' ').length <= MAX_CHARS) last.push(s)
    else out.push([s])
  }
  return out.map((p) => p.join(' '))
}

let generation = 0
let aborter: AbortController | null = null
let playing: AudioBufferSourceNode | null = null

async function fetchPhrase(c: AudioContext, input: string, signal: AbortSignal): Promise<AudioBuffer> {
  const token = getToken()
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch('/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Token ${token}` } : {}) },
        body: JSON.stringify({ ...VOICE, input }),
        signal,
      })
      if (!response.ok) throw new Error(`tts ${response.status}`)
      const bytes = await response.arrayBuffer()
      // Little-endian like every browser's platform; an odd trailing byte is dropped.
      const pcm = new Int16Array(bytes, 0, bytes.byteLength >> 1)
      const buffer = c.createBuffer(1, Math.max(1, pcm.length), SAMPLE_RATE)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < pcm.length; i++) data[i] = pcm[i] / 32768
      return buffer
    } catch (error) {
      if (signal.aborted || attempt >= 1) throw error
    }
  }
}

function playBuffer(c: AudioContext, buffer: AudioBuffer): Promise<void> {
  return new Promise((resolve) => {
    const source = c.createBufferSource()
    source.buffer = buffer
    source.connect(c.destination)
    source.onended = () => resolve()
    playing = source
    source.start()
  })
}

async function speakWithServer(text: string) {
  const c = audioContext()
  if (!c) return
  const g = ++generation
  aborter = new AbortController()
  const { signal } = aborter
  const list = phrases(text)
  try {
    let next = list.length > 0 ? fetchPhrase(c, list[0], signal) : null
    for (let i = 0; next; i++) {
      const buffer = await next
      if (g !== generation) return
      // The next phrase is generated while this one plays (about 2.4x faster than it plays).
      next = i + 1 < list.length ? fetchPhrase(c, list[i + 1], signal) : null
      next?.catch(() => {}) // awaited next turn; an abort must not surface as unhandled
      duckMusic(true)
      await playBuffer(c, buffer)
      if (g !== generation) return
    }
  } catch (error) {
    if (!signal.aborted) console.warn('Narration unavailable', error)
  } finally {
    if (g === generation) duckMusic(false)
  }
}

function speakWithBrowser(text: string, lang: string) {
  const synth = window.speechSynthesis
  if (!synth || !text.trim()) return
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = 0.95
  utterance.onstart = () => duckMusic(true)
  utterance.onend = utterance.onerror = () => duckMusic(false)
  synth.speak(utterance)
}

/** Reads `text` aloud in the page's language, cutting off whatever was being read. */
export function speak(text: string, lang: string) {
  stopSpeaking()
  if (lang.startsWith('ko')) void speakWithServer(text)
  else speakWithBrowser(text, lang)
}

export function stopSpeaking() {
  generation++
  aborter?.abort()
  aborter = null
  try {
    playing?.stop()
  } catch {
    /* not started or already stopped */
  }
  playing = null
  window.speechSynthesis?.cancel()
  duckMusic(false)
}
