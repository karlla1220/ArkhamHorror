import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a customizable card shows only its taken upgrades, with chosen values filled in', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { takenUpgradeLines, upgradeChoiceText } = await server.ssrLoadModule('/src/arkham/upgrades.ts')
  const value = c => upgradeChoiceText(c, tr => ({ Monster: '괴물', Humanoid: '인간형' })[tr] ?? tr, title => title)

  // Runic Axe: rows line up with the engine's map; a row counts once its marks reach the def.
  const axeSheet = '□ <b>가보.</b> -1 비용\n□ <b>영광의 룬 각인.</b> 추가\n□□□ <b>고대의 힘.</b> 3번까지'
  const axeDefs = [['Heirloom', 1], ['InscriptionOfGlory', 1], ['AncientPower', 3]]
  assert.deepEqual(takenUpgradeLines(axeSheet, axeDefs, [[0, [1, []]], [2, [2, []]]], value), ['<b>가보.</b> -1 비용'])
  assert.deepEqual(takenUpgradeLines(axeSheet, axeDefs, [], value), [])

  // Grizzled: row 0 is the engine's ChoicePlaceholder, shown once traits are chosen.
  const grizzled = '선택한 [[특성]]: _____\n□ <b>전문가.</b> 다른 특성을 하나 더: _____\n□□ <b>전문가.</b> 하나 더'
  const gDefs = [['ChoicePlaceholder', 0], ['Specialist', 1], ['Specialist2', 2]]
  assert.deepEqual(
    takenUpgradeLines(grizzled, gDefs, [[0, [0, [{ tag: 'ChosenTrait', contents: 'Monster' }]]], [1, [1, [{ tag: 'ChosenTrait', contents: 'Humanoid' }]]]], value),
    ['선택한 [[특성]]: 괴물', '<b>전문가.</b> 다른 특성을 하나 더: 인간형'],
  )

  // Living Ink: a chosen skill reads as its icon token.
  assert.equal(value({ tag: 'ChosenSkill', contents: 'SkillWillpower' }), '[willpower]')
  // Text and def out of step: no guess, the caller falls back to the printed sheet.
  assert.equal(takenUpgradeLines(axeSheet, axeDefs.slice(1), [], value), null)
  assert.equal(takenUpgradeLines(null, axeDefs, [], value), null)
})
