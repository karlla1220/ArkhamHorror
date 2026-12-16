import { isManifestedSpiritAsset } from '@/arkham/spiritVisuals'
import type { Asset } from '@/arkham/types/Asset'
import { TokenType } from '@/arkham/types/Token'

function modifierTotal(asset: Asset, tag: 'HealthModifier' | 'SanityModifier'): number {
  return (asset.modifiers ?? []).reduce((acc, m) => {
    const t: any = m.type
    return t?.tag === tag ? acc + t.contents : acc
  }, 0)
}

/* Damage and horror are assigned before they are applied, so a card can already
 * be dead while it is still sitting in play waiting for the rest of the
 * assignment. Say so, or the player soaks the remainder onto a corpse.
 * The board's asset card (Asset.vue) and the HUD tile both mark it. */
export function assetWillBeDefeated(asset: Asset): boolean {
  if (isManifestedSpiritAsset(asset)) return false
  const cannotBeDefeated = (asset.modifiers ?? []).some((m) => {
    const t: any = m.type
    return t?.tag === 'OtherModifier' && t?.contents === 'CannotBeDefeated'
  })
  if (cannotBeDefeated) return false
  if (asset.assignedHealthDamage <= 0 && asset.assignedSanityDamage <= 0) return false
  const damage = (asset.tokens[TokenType.Damage] || 0) + asset.assignedHealthDamage - asset.assignedHealthHeal
  const horror = (asset.tokens[TokenType.Horror] || 0) + asset.assignedSanityDamage - asset.assignedSanityHeal
  const { health, sanity } = asset
  return (health !== null && damage >= health + modifierTotal(asset, 'HealthModifier'))
    || (sanity !== null && horror >= sanity + modifierTotal(asset, 'SanityModifier'))
}
