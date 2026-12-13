/*
 * The narration voice: a story passage read aloud as it is shown. Off unless
 * "Narration" is switched on in this browser; the music ducks under it.
 *
 * Korean is read by our TTS server (Qwen3-TTS, voice "minjoon") through the site's
 * /tts relay (ko/macmini/nginx: signed-in players only, each phrase generated once and
 * cached, so every seat gets the same audio and the GPU says it once). The passage goes
 * a few sentences at a time, in order, the next fetched while one plays: the first words
 * come in about a second. If the server fails, the passage is just not read -- its text
 * is on the screen. Other languages use the browser's own speech synthesis.
 */
import { ref } from 'vue'
import { duckMusic } from '@/arkham/music'
import { audioContext } from '@/arkham/sfx'
import { getToken } from '@/authToken'

export const NARRATION_KEY = 'arkhamNarrationEnabled'

// What every seat sends for the same phrase must be byte-identical: it is the cache key.
// The style is one short English line, as the model card writes them ("Very happy."); no "trembling", which drifted bright.
const VOICE = { model: 'qwen3-tts', voice: 'minjoon', language: 'Korean', instructions: 'Speak quietly and calmly, like reading a horror story aloud.', response_format: 'pcm', stream_format: 'audio' }
const SAMPLE_RATE = 24000 // 16-bit signed LE mono PCM
const MAX_CHARS = 150
const MIN_CHARS = 20

export function narrationEnabled(): boolean {
  try {
    return localStorage.getItem(NARRATION_KEY) !== 'false' // on unless turned off
  } catch {
    return true
  }
}

/* The passage cut into phrases of one to three whole sentences, at most MAX_CHARS unless
 * one sentence is longer. The first is one sentence alone, so the voice starts soonest.
 * A fragment shorter than MIN_CHARS (a title, "1장: 회합") never goes alone: the model reading
 * one often runs on past it, babbling for seconds (2 of 8 tries; 0 of 8 joined to the next
 * sentence). A line without a closing mark gets a full stop, so the title ends as a sentence. */
export function phrases(text: string): string[] {
  const sentences = text
    .replace(/[-]/g, '') // icon-font glyphs (tokens, skill icons) have no reading
    .split(/(?<=[.!?。…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s))
    .map((s) => (/[.!?。…]["'”’)]*$/.test(s) ? s : `${s}.`))
  const out: string[][] = []
  for (const s of sentences) {
    const last = out[out.length - 1]
    const prev = last?.join(' ') ?? ''
    if (last && (prev.length < MIN_CHARS || (out.length > 1 && last.length < 3 && `${prev} ${s}`.length <= MAX_CHARS))) last.push(s)
    else out.push([s])
  }
  return out.map((p) => p.join(' '))
}

// True from speak() until the voice ends or is cut: what waits its turn (useFrontNarration) watches it.
export const speaking = ref(false)

let generation = 0
let aborter: AbortController | null = null
// Everything scheduled to sound, so a skip stops it all.
const sources = new Set<AudioBufferSourceNode>()

/* Streams one phrase: each chunk of PCM is scheduled the moment it arrives, right after the
 * last one (`at`, the context time the voice is booked up to), so the voice starts about
 * 0.1 s after the request and never waits for a whole phrase. Returns the new `at`. */
async function streamPhrase(c: AudioContext, input: string, at: number, signal: AbortSignal, g: number): Promise<number> {
  const token = getToken()
  for (let attempt = 0; ; attempt++) {
    let played = false
    // Reading takes 0.17-0.3 s a character; audio past this is the model running on, cut off.
    let left = Math.round((2 + 0.3 * input.length) * SAMPLE_RATE)
    try {
      const response = await fetch('/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Token ${token}` } : {}) },
        body: JSON.stringify({ ...VOICE, input }),
        signal,
      })
      if (!response.ok || !response.body) throw new Error(`tts ${response.status}`)
      const reader = response.body.getReader()
      let carry: Uint8Array | null = null // an odd byte waits for its pair
      for (;;) {
        const { done, value } = await reader.read()
        if (done || g !== generation) return at
        const bytes: Uint8Array = carry ? new Uint8Array([...carry, ...value]) : value
        const even = bytes.byteLength & ~1
        carry = even < bytes.byteLength ? bytes.slice(even) : null
        if (even === 0) continue
        // Little-endian like every browser's platform.
        const pcm = new Int16Array(bytes.slice(0, even).buffer).subarray(0, left)
        left -= pcm.length
        const buffer = c.createBuffer(1, pcm.length, SAMPLE_RATE)
        const data = buffer.getChannelData(0)
        for (let i = 0; i < pcm.length; i++) data[i] = pcm[i] / 32768
        const source = c.createBufferSource()
        source.buffer = buffer
        source.connect(c.destination)
        source.onended = () => sources.delete(source)
        sources.add(source)
        at = Math.max(at, c.currentTime + 0.05)
        source.start(at)
        at += buffer.duration
        played = true
        duckMusic(true)
        if (left <= 0) {
          void reader.cancel()
          return at
        }
      }
    } catch (error) {
      // A phrase already half heard is not repeated; one that never started is tried once more.
      if (signal.aborted || played || attempt >= 1) throw error
    }
  }
}

async function speakWithServer(text: string) {
  const c = audioContext()
  if (!c) return void (speaking.value = false)
  const g = ++generation
  aborter = new AbortController()
  const { signal } = aborter
  let at = 0
  try {
    // One request at a time, back to back: generation runs ~2.4x faster than speech, so the
    // next phrase is booked before the last one has finished sounding.
    for (const phrase of phrases(text)) {
      at = await streamPhrase(c, phrase, at, signal, g)
      if (g !== generation) return
    }
    await new Promise((r) => setTimeout(r, Math.max(0, (at - c.currentTime) * 1000)))
  } catch (error) {
    if (!signal.aborted) console.warn('Narration unavailable', error)
  } finally {
    if (g === generation) {
      duckMusic(false)
      speaking.value = false
    }
  }
}

function speakWithBrowser(text: string, lang: string) {
  const synth = window.speechSynthesis
  if (!synth || !text.trim()) return void (speaking.value = false)
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = 0.95
  utterance.onstart = () => duckMusic(true)
  const g = generation // a cut utterance ends late, after the next one has started
  utterance.onend = utterance.onerror = () => {
    if (g !== generation) return
    duckMusic(false)
    speaking.value = false
  }
  synth.speak(utterance)
}

/** Reads `text` aloud in the page's language, cutting off whatever was being read. */
export function speak(text: string, lang: string) {
  stopSpeaking()
  speaking.value = true
  if (lang.startsWith('ko')) void speakWithServer(text)
  else speakWithBrowser(text, lang)
}

export function stopSpeaking() {
  generation++
  aborter?.abort()
  aborter = null
  for (const source of sources) {
    try {
      source.stop()
    } catch {
      /* not started or already stopped */
    }
  }
  sources.clear()
  window.speechSynthesis?.cancel()
  duckMusic(false)
  speaking.value = false
}
