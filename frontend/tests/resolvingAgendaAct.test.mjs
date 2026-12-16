import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('an agenda or act on its back side is the one being resolved', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const store = new Map()
  globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const { createPinia, setActivePinia } = await server.ssrLoadModule('pinia')
  setActivePinia(createPinia())
  const { findResolvingAgendaAct } = await server.ssrLoadModule('/src/arkham/interpreter/agendaActAdvance.ts')

  const agenda = (side, flipped = false) => ({ id: '01105', flipped, sequence: { step: 1, side } })
  const act = (side) => ({ id: '01108', sequence: { number: 1, side } })

  assert.equal(findResolvingAgendaAct({ agendas: { a: agenda('A') }, acts: { b: act('A') } }), null)
  const resolvingAgenda = findResolvingAgendaAct({ agendas: { a: agenda('B', true) }, acts: { b: act('A') } })
  assert.equal(resolvingAgenda?.kind, 'agenda')
  assert.equal(resolvingAgenda?.entityId, '01105')
  assert.equal(resolvingAgenda?.flipped, true)
  const resolvingAct = findResolvingAgendaAct({ agendas: { a: agenda('A') }, acts: { b: act('B') } })
  assert.equal(resolvingAct?.kind, 'act')
  assert.equal(resolvingAct?.stepLabel, '1b')
  const stranger = (id) => findResolvingAgendaAct({ agendas: {}, acts: { b: { id, sequence: { number: 2, side: 'B' } } } })?.backImageUrl
  assert.match(stranger('c03047b'), /03047bb\./, 'a versioned act shows its own back, not its front')
  assert.match(stranger('c03047a'), /03047ab\./)
  assert.match(stranger('c03047c'), /03047cb\./)
  assert.match(stranger('c03321a'), /03321ab\./)
  assert.match(stranger('c05286a'), /05286b\./, 'an act whose back is another card shows that card')
  assert.match(stranger('c10607a'), /10607b\./)
  assert.equal(findResolvingAgendaAct({ agendas: { a: agenda('C') }, acts: {} }), null, 'a second chain front is not mid-resolution')
})
