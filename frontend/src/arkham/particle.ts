/** The Korean particle 'with / by' after a name: 으로 after a final consonant but ㄹ, else 로;
 * (으)로 when the name doesn't end in Hangul. An English 'with' reads around it in the en
 * strings, which leave it out. */
export function withParticle(name: string): string {
  const last = name.trim().at(-1) ?? ''
  const code = last.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return '(으)로'
  const jong = code % 28
  return jong === 0 || jong === 8 ? '로' : '으로'
}
