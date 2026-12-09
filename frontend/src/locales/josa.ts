/* Korean particles depend on whether the word before them ends in a final
 * consonant (받침). Messages write both forms, "{name}을(를)", because the
 * name is only known at runtime; this picks the right one once it is. */

// [with 받침, without 받침]
const PAIRS: Record<string, [string, string]> = {
  '을(를)': ['을', '를'],
  '를(을)': ['을', '를'],
  '이(가)': ['이', '가'],
  '가(이)': ['이', '가'],
  '은(는)': ['은', '는'],
  '는(은)': ['은', '는'],
  '와(과)': ['과', '와'],
  '과(와)': ['과', '와'],
  '(으)로': ['으로', '로'],
}

const PATTERN = /(을\(를\)|를\(을\)|이\(가\)|가\(이\)|은\(는\)|는\(은\)|와\(과\)|과\(와\)|\(으\)로)/g

// 영 일 이 삼 사 오 육 칠 팔 구: true = 받침, 'ㄹ' = ㄹ 받침
const DIGITS: (boolean | 'ㄹ')[] = [true, 'ㄹ', false, true, false, false, true, 'ㄹ', 'ㄹ', false]

/** true = 받침, 'ㄹ' = ㄹ 받침 (takes 로, not 으로), false = none, null = unknown */
function finalOf(text: string): boolean | 'ㄹ' | null {
  // Look past markup and closing punctuation: "<b>롤랜드</b>"을(를), “이름”과(와)
  const plain = text.replace(/<[^>]*>/g, '').replace(/[\s"'”’)\]】」』*_]+$/u, '')
  const ch = plain.at(-1)
  if (!ch) return null
  const code = ch.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28
    return jong === 0 ? false : jong === 8 ? 'ㄹ' : true
  }
  if (ch >= '0' && ch <= '9') return DIGITS[Number(ch)]
  return null
}

export function resolveJosa(text: string): string {
  if (!text.includes('(')) return text
  return text.replace(PATTERN, (josa, _m, offset: number) => {
    const fin = finalOf(text.slice(0, offset))
    if (fin === null) return josa
    const [withFinal, without] = PAIRS[josa]
    if (josa === '(으)로') return fin === true ? withFinal : without
    return fin ? withFinal : without
  })
}

/* <i18n-t> hands the hook its parts instead of a string: text nodes with the
 * slot contents between them. A particle opening a text node follows the slot
 * before it, which says what it reads as through `data-josa-text`. */
type Node = { children?: unknown; props?: Record<string, unknown> | null } | unknown[] | string | null | undefined

function nodeText(node: Node): string | null {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.length > 0 ? nodeText(node[node.length - 1] as Node) : null
  if (!node || typeof node !== 'object') return null
  const tagged = node.props?.['data-josa-text']
  if (typeof tagged === 'string') return tagged
  if (Array.isArray(node.children)) return nodeText(node.children as Node) // a Fragment
  return !node.props && typeof node.children === 'string' ? node.children : null
}

export function resolveJosaNodes<T extends unknown[]>(nodes: T): T {
  nodes.forEach((node, i) => {
    const n = node as Node
    if (!n || typeof n !== 'object' || Array.isArray(n) || n.props || typeof n.children !== 'string') return
    const text = n.children
    const before = i > 0 ? nodeText(nodes[i - 1] as Node) : null
    n.children = before ? resolveJosa(before + text).slice(before.length) : resolveJosa(text)
  })
  return nodes
}
