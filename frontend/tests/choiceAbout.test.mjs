import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const choice = (index, message, highlightIds = []) => ({ index, message, highlightIds })

test('a choice is about the things a panel or strip holds, and opens it only when nothing else is left', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { choiceIsAbout, onlyChoicesAbout } = await server.ssrLoadModule('/src/arkham/composables/useActionHub.ts')

  // The scenario reference panel: a scenario ability (by index), a sealed token (by id), a set-aside key.
  const about = { indexes: new Set([0]), ids: new Set(['token-1']), keys: [{ tag: 'SkullKey' }] }
  const ability = choice(0, { tag: 'AbilityLabel' })
  const sealed = choice(1, { tag: 'TargetLabel' }, ['token-1'])
  const key = choice(2, { tag: 'KeyLabel', key: { tag: 'SkullKey' } })
  const otherKey = choice(3, { tag: 'KeyLabel', key: { tag: 'BlueKey' } })
  const elsewhere = choice(4, { tag: 'TargetLabel' }, ['loc-1'])
  const info = choice(5, { tag: 'Info' })

  assert.equal(choiceIsAbout(ability, about), true)
  assert.equal(choiceIsAbout(sealed, about), true)
  assert.equal(choiceIsAbout(key, about), true)
  assert.equal(choiceIsAbout(otherKey, about), false, 'another key is not this one')
  assert.equal(choiceIsAbout(elsewhere, about), false)

  const board = (allChoices) => ({ surface: 'actions', allChoices })
  const isAbout = (c) => choiceIsAbout(c, about)
  // Opens by itself only when every choice that does something is in there; read-only rows don't count.
  assert.equal(onlyChoicesAbout(board([ability, sealed, info]), isAbout), true)
  assert.equal(onlyChoicesAbout(board([ability, elsewhere]), isAbout), false)
  assert.equal(onlyChoicesAbout(board([info]), isAbout), false, 'nothing to do is not a reason to open')
  assert.equal(onlyChoicesAbout(board([]), isAbout), false)
  for (const surface of ['triggers', 'forcedTriggers'])
    assert.equal(onlyChoicesAbout({ surface, allChoices: [ability] }, isAbout), false, 'a screen of its own asks: nothing opens over it')
})
