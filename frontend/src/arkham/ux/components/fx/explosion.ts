import type { Location } from '@/arkham/types/Location'

/** ExplosionBurst's frames, 6x6 of 320px: fetched before the first one (it lasts a second). */
export const explosionSheet = `${import.meta.env.BASE_URL}img/arkham/scene/explosion.avif`
export const preloadExplosion = () => { new Image().src = explosionSheet }

/** The engine's mark of an explosion on a place (UIModifier Explosion: Dynamite Blast), which stays
 * until the next answer: a key of the effect that set it off; null for none. */
export function explosionOf(location: Pick<Location, 'modifiers'> | undefined): string | null {
  const m = location?.modifiers.find(({ type }) => type.tag === 'UIModifier' && type.contents === 'Explosion')
  return m ? (m.effect ?? JSON.stringify(m.source)) : null
}
