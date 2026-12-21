import { useI18n } from 'vue-i18n'
import {
  choiceRowTitle,
  forcedParagraphsHtml,
  formatChoiceDescriptionHtml,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import type { InterpretedChoice } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

/* What a trigger's 선택지 줄 says and shows, wherever it is drawn (TriggerRow, and the single
 * forced trigger the trigger window shows as a scene). */
export function useTriggerRow(game: () => Game) {
  const { t, te } = useI18n()
  const dbCards = useDbCardStore()
  const title = (item: InterpretedChoice): string => choiceRowTitle(item, game(), dbCards, t, te)
  // Most forced abilities come with no engine tooltip, so the description is the source card's
  // whole text, its paragraphs joined by ' · ' (spawn, forced, ...). Here it is the forced
  // ability that fires: keep what follows the forced keyword ('강제 -', which the badge already
  // says) in the paragraphs that open with it, or all of the text when none do.
  const descHtml = (item: InterpretedChoice): string | null => {
    const html = formatChoiceDescriptionHtml(item, t, dbCards)
    if (!html || item.ability?.tooltip) return html
    return forcedParagraphsHtml(html, [t('Forced'), 'Forced'])
  }
  const image = (item: InterpretedChoice, width?: number): string | null =>
    resolveEntityThumbnailUrl(game(), item.sourceRef, width) ?? resolveEntityThumbnailUrl(game(), item.targetRef, width)
  const overlayId = (item: InterpretedChoice): string | undefined =>
    resolveEntityOverlayImageId(game(), item.sourceRef) ?? resolveEntityOverlayImageId(game(), item.targetRef)
  return { title, descHtml, image, overlayId }
}
