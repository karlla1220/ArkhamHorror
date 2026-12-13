import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test('narration: a passage goes one sentence first, then up to three per phrase, glyphs and empty lines dropped', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { phrases } = await server.ssrLoadModule('/src/arkham/narration.ts')
  assert.deepEqual(phrases('하나. 둘! 셋? 넷. 다섯.\n\n 여섯.\n'), ['하나.', '둘! 셋? 넷.', '다섯. 여섯.'])
  const long = '가'.repeat(147) + '.'
  assert.deepEqual(phrases(`처음. ${long} 끝.`), ['처음.', long, '끝.'])
  assert.deepEqual(phrases('  \n '), [])
})
