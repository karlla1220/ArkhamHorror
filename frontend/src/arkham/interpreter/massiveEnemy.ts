import type { ArkhamDBCard } from '@/stores/dbCards'
import type { Enemy } from '@/arkham/types/Enemy'

/* The engine sends no enemy keywords; the printed keyword line does: "Massive." is one sentence of a
 * line in the English text ("Massive. Hunter. Retaliate"), so a "non-Massive enemy" in an ability
 * never reads as one. */
export function isMassiveCard(card: ArkhamDBCard | null | undefined): boolean {
  return (card?.real_text ?? '').split('\n').some((line) => line.split(/\.\s*/).includes('Massive'))
}

/* A massive enemy closing in on its location: engaged, which the engine says only of a ready one, with
 * everyone there (Helpers/Enemy.hs enemyEngagedInvestigators). Exhausted, or with no one there, its
 * engaged list is empty and it stands beside the location like any enemy. */
export function isMassiveClosingIn(enemy: Enemy, card: ArkhamDBCard | null | undefined): boolean {
  return isMassiveCard(card) && (enemy.engagedInvestigators ?? []).length > 0
}
