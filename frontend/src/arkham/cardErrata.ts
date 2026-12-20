import { formatContent } from '@/arkham/helpers'
import type { CardDef } from '@/arkham/types/CardDef'

/** A card's errata as HTML. The engine sends it in English; a locale may have its own by card code,
 *  '' where its print already reads corrected and there is nothing to say. */
export function cardErrataHtml(def: CardDef | null | undefined, t: (key: string) => string, te: (key: string) => boolean): string | null {
  if (!def?.errata) return null
  const key = `hud.errata.text.${def.cardCode.replace(/^c/, '')}`
  return formatContent(te(key) ? t(key) : def.errata) || null
}
