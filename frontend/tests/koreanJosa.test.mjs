import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createTextVNode, createVNode, Fragment } from 'vue'


test('Korean particles follow the word before them', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { resolveJosa, resolveJosaNodes } = await server.ssrLoadModule('/src/locales/josa.ts')

  assert.equal(resolveJosa('구울 → 롤랜드 뱅크스와(과) 교전'), '구울 → 롤랜드 뱅크스와 교전')
  assert.equal(resolveJosa('구울 → 웬디 애덤스와(과) 교전'), '구울 → 웬디 애덤스와 교전')
  assert.equal(resolveJosa('쥐 떼 → 아그네스 베이커와(과) 교전'), '쥐 떼 → 아그네스 베이커와 교전')
  assert.equal(resolveJosa('보안관 → 데이지 워커와(과) 교전 해제'), '보안관 → 데이지 워커와 교전 해제')
  assert.equal(resolveJosa('굶주린 구울과(와)'), '굶주린 구울과')
  assert.equal(resolveJosa('소방 도끼을(를) 덱에 추가'), '소방 도끼를 덱에 추가')
  assert.equal(resolveJosa('"단검"을(를) 삭제할까요?'), '"단검"을 삭제할까요?')
  assert.equal(resolveJosa('<span class="x">서재</span>이(가) 공개됨'), '<span class="x">서재</span>가 공개됨')
  assert.equal(resolveJosa('v3(으)로 업데이트'), 'v3으로 업데이트')
  assert.equal(resolveJosa('v2(으)로 업데이트'), 'v2로 업데이트')
  assert.equal(resolveJosa('지하실(으)로 이동'), '지하실로 이동')
  assert.equal(resolveJosa('현관(으)로 이동'), '현관으로 이동')
  assert.equal(resolveJosa('복도(으)로 이동'), '복도로 이동')
  assert.equal(resolveJosa('Bless을(를) 되돌림'), 'Bless을(를) 되돌림', 'Latin stays ambiguous')
  assert.equal(resolveJosa('을(를) 시작'), '을(를) 시작', 'nothing before it')
  assert.equal(resolveJosa('평범한 문장'), '평범한 문장')

  // <i18n-t>: "{enemy} → {investigator}와(과) 교전" arrives as nodes
  const slot = (name) => [createVNode(Fragment, null, [createVNode('span', { 'data-josa-text': name }, name)])]
  const nodes = resolveJosaNodes([slot('구울'), createTextVNode(' → '), slot('웬디 애덤스'), createTextVNode('와(과) 교전 해제')])
  assert.equal(nodes[3].children, '와 교전 해제')
  const roland = resolveJosaNodes([slot('굶주린 구울'), createTextVNode('을(를) 처치')])
  assert.equal(roland[1].children, '을 처치')
  const untagged = resolveJosaNodes([createVNode('span', { class: 'x' }, 'x'), createTextVNode('을(를) 처치')])
  assert.equal(untagged[1].children, '을(를) 처치', 'unknown slot text keeps both forms')
})
