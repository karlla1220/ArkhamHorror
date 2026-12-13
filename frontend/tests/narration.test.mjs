import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test('narration: a passage goes one sentence first, then up to three per phrase, a short fragment joined to the next, glyphs and empty lines dropped', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { phrases } = await server.ssrLoadModule('/src/arkham/narration.ts')
  const a = '첫 문장은 스무 글자를 넘기는 길이입니다.'
  const b = '둘째 문장도 스무 글자를 넘기는 길이입니다.'
  assert.deepEqual(phrases(`${a} ${b} 셋? 넷! 다섯.\n\n 여섯.\n`), [a, `${b} 셋? 넷!`, '다섯. 여섯.'])
  const long = '가'.repeat(147) + '.'
  assert.deepEqual(phrases(`${a} ${long} 끝.`), [a, long, '끝.'])
  // a title is never read alone (the model runs on past it), and ends as a sentence
  assert.deepEqual(phrases(`1장: 회합\n${a} ${b}`), [`1장: 회합. ${a}`, `${b}`])
  assert.deepEqual(phrases('  \n '), [])
})
