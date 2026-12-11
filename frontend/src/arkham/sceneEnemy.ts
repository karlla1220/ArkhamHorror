/* The enemy scene card is composed, not baked: the body is the bar frame (765x655, open below its bar)
 * over the art cut from the card's own image (SceneEnemyArt); the diamonds (690x348) with
 * fight/health/evade in them sit above it and rise past its top (SceneEnemyStats), and the attack
 * hangs as discs (SceneEnemyDiscs). The body owns the card's rings (usable, attacking, hovered), so
 * they follow its rectangle, and the diamonds cover the ring's top edge. No name: the scene card is a
 * token, and where the card's words matter the whole card shows instead. Both images are made from
 * the ACT kit, so they are local-only assets (public/img/arkham/ko/scene/, gitignored), served from
 * this app's own origin. The first <img> that fails to load one marks the card missing here, and
 * every scene card falls back to the ordinary card together. */
import { ref } from 'vue'

const missing = ref(false)

const dir = `${import.meta.env.BASE_URL}img/arkham/ko/scene/`

/** The body frame's URL, or null when the scene card's images are not there. */
export function sceneEnemyFrame(): string | null {
  return missing.value ? null : `${dir}enemy-frame-bar.webp`
}

export const sceneEnemyGems = `${dir}enemy-frame-gems.webp`

export function markSceneEnemyFrameMissing() {
  missing.value = true
}
