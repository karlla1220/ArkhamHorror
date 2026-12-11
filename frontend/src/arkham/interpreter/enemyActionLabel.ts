import type { Game } from '@/arkham/types/Game'
import { lookupCardName, type CardLookup } from './choiceDisplay'

type TranslateFn = (key: string, params?: Record<string, unknown>) => string

function findEnemyIdInMessages(messages: unknown[] | undefined): string | null {
  if (!Array.isArray(messages)) return null
  let enemyId: string | null = null
  const walk = (node: unknown, depth: number) => {
    if (enemyId !== null || depth > 6 || node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1)
      return
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      if (obj.tag === 'EnemyTarget' && typeof obj.contents === 'string') {
        enemyId = obj.contents
        return
      }
      if ('contents' in obj) walk(obj.contents, depth + 1)
    }
  }
  walk(messages, 0)
  return enemyId
}

function resolveEnemyMatch(
  rawEnemyName: string,
  messages: unknown[] | undefined,
  game: Game,
  dbCards: CardLookup | null | undefined,
): { enemyId: string | null; cardCode: string | null; localizedName: string } {
  const fromMessages = findEnemyIdInMessages(messages)
  if (fromMessages && game.enemies?.[fromMessages]) {
    const enemy = game.enemies[fromMessages]
    return {
      enemyId: enemy.id,
      cardCode: enemy.cardCode,
      localizedName: lookupCardName(dbCards, enemy.cardCode, rawEnemyName),
    }
  }

  const stTarget = game.skillTest?.target
  if (stTarget?.tag === 'EnemyTarget' && typeof stTarget.contents === 'string') {
    const enemy = game.enemies?.[stTarget.contents]
    if (enemy) {
      return {
        enemyId: enemy.id,
        cardCode: enemy.cardCode,
        localizedName: lookupCardName(dbCards, enemy.cardCode, rawEnemyName),
      }
    }
  }

  const trimmed = rawEnemyName.trim().toLowerCase()
  for (const enemy of Object.values(game.enemies ?? {})) {
    const cleanCode = enemy.cardCode.replace(/^c/, '')
    const record = dbCards?.getDbCard?.(cleanCode)
    if (
      record &&
      (record.real_name?.toLowerCase() === trimmed || record.name?.toLowerCase() === trimmed)
    ) {
      return {
        enemyId: enemy.id,
        cardCode: enemy.cardCode,
        localizedName: record.name || rawEnemyName,
      }
    }
  }

  const byRealName = dbCards?.dbCardsByRealName?.get?.(rawEnemyName.trim())
  if (byRealName) {
    return {
      enemyId: null,
      cardCode: byRealName.code,
      localizedName: byRealName.name || rawEnemyName,
    }
  }

  return {
    enemyId: null,
    cardCode: null,
    localizedName: rawEnemyName,
  }
}

export interface LocalizedEnemyActionLabel {
  title: string
  kind: 'fight' | 'evade'
  enemyId: string | null
  cardCode: string | null
}

/**
 * Localizes raw engine Fight/Evade ST.7 result labels (`"Damage Ravenous Ghoul"`,
 * `"Evade Ghoul Priest"`) using the live enemy entity & localized ArkhamDB card name.
 */
export function localizeEnemyActionLabel(
  rawLabel: string,
  game: Game,
  dbCards: CardLookup | null | undefined,
  t: TranslateFn,
  messages?: unknown[],
): LocalizedEnemyActionLabel | null {
  const trimmed = rawLabel.trim()
  const dmgMatch = trimmed.match(/^Damage\s+(.+)$/)
  if (dmgMatch) {
    const resolved = resolveEnemyMatch(dmgMatch[1], messages, game, dbCards)
    return {
      title: t('hud.skillTest.damageEnemyLabel', { name: resolved.localizedName }),
      kind: 'fight',
      enemyId: resolved.enemyId,
      cardCode: resolved.cardCode,
    }
  }
  const evadeMatch = trimmed.match(/^Evade\s+(.+)$/)
  if (evadeMatch) {
    const resolved = resolveEnemyMatch(evadeMatch[1], messages, game, dbCards)
    return {
      title: t('hud.skillTest.evadeEnemyLabel', { name: resolved.localizedName }),
      kind: 'evade',
      enemyId: resolved.enemyId,
      cardCode: resolved.cardCode,
    }
  }
  return null
}
