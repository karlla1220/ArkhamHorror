/* The enemy scene card is composed, not baked: the body is the bar frame (765x655, open below its bar)
 * over the art cut from the card's own image (SceneEnemyArt); the diamonds (690x348) with
 * fight/health/evade in them sit above it and rise past its top (SceneEnemyStats), and the attack
 * hangs as discs (SceneEnemyDiscs). The body owns the card's rings (usable, attacking, hovered), so
 * they follow its rectangle, and the diamonds cover the ring's top edge. No name: the scene card is a
 * token, and where the card's words matter the whole card shows instead. Both frames are this app's
 * own images (public/img/arkham/scene/), with no words on them, so every language uses them. */

const dir = `${import.meta.env.BASE_URL}img/arkham/scene/`

/** The body frame. */
export const sceneEnemyFrame = `${dir}enemy-frame-bar.webp`

/** The fight/health/evade diamonds. */
export const sceneEnemyGems = `${dir}enemy-frame-gems.webp`
