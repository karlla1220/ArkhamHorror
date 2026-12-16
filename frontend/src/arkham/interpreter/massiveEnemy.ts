import type { ArkhamDBCard } from '@/stores/dbCards'

/* The engine sends no enemy keywords; the printed keyword line does: "Massive." is one sentence of a
 * line in the English text ("Massive. Hunter. Retaliate"), so a "non-Massive enemy" in an ability
 * never reads as one. */
export function isMassiveCard(card: ArkhamDBCard | null | undefined): boolean {
  return (card?.real_text ?? '').split('\n').some((line) => line.split(/\.\s*/).includes('Massive'))
}
