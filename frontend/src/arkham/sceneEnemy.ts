/* Where an enemy's baked scene card lives, and whether to use it.
 *
 * The scene cards are local Korean assets (public/img/arkham/ko/scene/enemy/<art>.webp, gitignored,
 * baked outside this repo): only used in Korean, served from this app's own origin (never the asset
 * host), and possibly absent for any one enemy. The first <img> that fails to load one marks it
 * missing here, so every place showing that enemy (focus card, board, engaged token) falls back to
 * its ordinary picture together instead of each failing on its own. */
import { reactive } from 'vue'

const missing = reactive(new Set<string>())

/** The scene card's URL for this art id, or null when it is not to be used (not Korean, or missing). */
export function sceneEnemySrc(artId: string | null | undefined): string | null {
  if (!artId || missing.has(artId)) return null
  if ((localStorage.getItem('language') || 'en') !== 'ko') return null
  return `${import.meta.env.BASE_URL}img/arkham/ko/scene/enemy/${artId}.webp`
}

export function markSceneEnemyMissing(artId: string) {
  missing.add(artId)
}
