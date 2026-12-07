import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath, URL } from 'node:url'

import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

const koTable = JSON.parse(readFileSync(new URL('../src/locales/ko/engineText.json', import.meta.url), 'utf8'))

test('pattern captures fall back to the localized card name', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { registerEngineText, localizeEngineText } = await server.ssrLoadModule('/src/arkham/engineText.ts')
  const { useDbCardStore } = await server.ssrLoadModule('/src/stores/dbCards.ts')
  registerEngineText('ko', koTable)

  // Without an active pinia the capture stays as it is.
  assert.equal(localizeEngineText('Damage Ravenous Ghoul', 'ko'), 'Ravenous Ghoul에게 피해 주기')

  setActivePinia(createPinia())
  useDbCardStore().dbCards = [{ code: '01161', name: '굶주린 구울', real_name: 'Ravenous Ghoul' }]

  assert.equal(localizeEngineText('Damage Ravenous Ghoul', 'ko'), '굶주린 구울에게 피해 주기')
  assert.equal(localizeEngineText('Damage', 'ko'), '피해')
  assert.equal(localizeEngineText('Give Red key', 'ko'), koTable.exact.Red + ' 열쇠 주기')
  assert.equal(localizeEngineText('Damage Unknown Thing', 'ko'), 'Unknown Thing에게 피해 주기')
})
