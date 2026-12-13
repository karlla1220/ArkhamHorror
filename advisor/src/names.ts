/* The answer names cards as [[code]]; here they become the card's name in the
 * player's language, and a Korean particle written right after the placeholder
 * is fixed to fit how the name ends (은/는, 이/가, 을/를, 과/와, 으로/로, ...). */

const PLACEHOLDER = /\[\[([0-9a-z]+)\]\]/gi

export function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1])
}

/* Every [[code]] a text uses, as a sorted list (a multiset to compare). */
export function placeholderBag(text: string): string {
  return placeholders(text).sort().join(',')
}

type Ending = 'none' | 'rieul' | 'other' | 'unknown'

// How a digit is read in Korean: 영 일 이 삼 사 오 육 칠 팔 구.
const DIGIT: Ending[] = ['other', 'rieul', 'none', 'other', 'none', 'none', 'other', 'rieul', 'rieul', 'none']

/* How a name ends when read aloud: no final consonant, ㄹ, another one, or not known. */
export function nameEnding(name: string): Ending {
  // Trailing punctuation is not read: "증거!", "“기막힌 아이디어가 있어!”", "(2)".
  const last = name.replace(/[^\p{L}\p{N}]+$/u, '').slice(-1)
  if (!last) return 'unknown'
  const code = last.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28
    return jong === 0 ? 'none' : jong === 8 ? 'rieul' : 'other'
  }
  if (/[0-9]/.test(last)) return DIGIT[Number(last)]
  // shortcut: a Latin ending (".45 Automatic" left untranslated) depends on how it is read; keep the particle as written.
  return 'unknown'
}

// [after a final consonant, after none]; longest first so 이에요 wins over 이.
const PAIRS: [string, string][] = [['이에요', '예요'], ['이랑', '랑'], ['이나', '나'], ['으로', '로'], ['은', '는'], ['이', '가'], ['을', '를'], ['과', '와']]
const PARTICLE = new RegExp(`^(${PAIRS.flat().sort((a, b) => b.length - a.length).join('|')})`)

function fitParticle(particle: string, rest: string, ending: Ending): string {
  if (ending === 'unknown') return particle
  const pair = PAIRS.find(([withFinal, without]) => particle === withFinal || particle === without)
  if (!pair) return particle
  // 이/가 and 나 also start other words ("이라서", "나중에"): only a particle when nothing Korean follows.
  if (['이', '가', '나'].includes(particle) && /^[가-힣]/.test(rest)) return particle
  if (pair[0] === '으로') return ending === 'other' ? '으로' : '로'
  return ending === 'none' ? pair[1] : pair[0]
}

/* [[code]] -> name; the particle right after it fixed for Korean. Unknown codes stay as they are. */
export function substituteNames(text: string, name: (code: string) => string | undefined, lang: string): string {
  let out = ''
  let last = 0
  for (const m of text.matchAll(PLACEHOLDER)) {
    const found = name(m[1])
    const at = m.index ?? 0
    out += text.slice(last, at)
    last = at + m[0].length
    if (!found) {
      out += m[0]
      continue
    }
    out += found
    if (lang !== 'ko') continue
    const after = text.slice(last)
    const p = PARTICLE.exec(after)?.[1]
    if (!p) continue
    out += fitParticle(p, after.slice(p.length), nameEnding(found))
    last += p.length
  }
  return out + text.slice(last)
}
