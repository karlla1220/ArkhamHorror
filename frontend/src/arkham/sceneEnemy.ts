/* The enemy scene card is composed, not baked: the shared frame (one image), the art cut from the
 * card's own image (SceneEnemyArt), and fight/health/evade and the attack discs drawn on top
 * (SceneEnemyStats, SceneEnemyDiscs). No name: the scene card is a token, and where the card's words
 * matter the whole card shows instead. The frame (diamonds over a bar, 765x657) is made from the ACT
 * kit, so it is a local-only asset (public/img/arkham/ko/scene/enemy-frame-diamond.webp, gitignored),
 * served from this app's own origin.
 * The first <img> that fails to load it marks it missing here, and every scene card falls back to
 * the ordinary card together. */
import { ref } from 'vue'

const missing = ref(false)

/** The frame's URL, or null when it is not there. */
export function sceneEnemyFrame(): string | null {
  return missing.value ? null : `${import.meta.env.BASE_URL}img/arkham/ko/scene/enemy-frame-diamond.webp`
}

export function markSceneEnemyFrameMissing() {
  missing.value = true
}
