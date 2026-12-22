import { computed, type Ref } from 'vue'
import { replaceArkhamDbText } from '@/arkham/helpers'
import { isBorrowedBack, lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { useDbCardStore } from '@/stores/dbCards'

/* A card's printed face, read from the card database: what the reveal screen and
 * the card view print beside the art. The code may carry the `c` prefix of a
 * backend CardCode; `asked` reads the back side when the database has one. */
export function useCardText(code: Ref<string>, asked: Ref<boolean>, fallbackTitle: Ref<string> = computed(() => '')) {
  const dbCards = useDbCardStore()
  const cleanCode = computed(() => code.value.replace(/^c/, ''))
  const dbCard = computed(
    () => dbCards.getDbCard(asked.value ? `${cleanCode.value}b` : cleanCode.value) ?? dbCards.getDbCard(cleanCode.value) ?? null,
  )

  // The back by its own code too (a story's `88024b`): its record is the front's.
  const flipped = computed(() => asked.value || (dbCard.value !== null && isBorrowedBack(cleanCode.value, dbCard.value)))

  const title = computed(() => {
    if (flipped.value && dbCard.value?.back_name) return dbCard.value.back_name
    if (dbCard.value?.name) return dbCard.value.name
    return lookupCardName(dbCards, code.value, fallbackTitle.value)
  })
  const subname = computed(() => dbCard.value?.subname ?? null)
  const typeLabel = computed(() => dbCard.value?.type_name ?? null)
  const traits = computed(() => {
    if (flipped.value && dbCard.value?.back_traits) return dbCard.value.back_traits
    return dbCard.value?.traits ?? dbCard.value?.real_traits ?? null
  })
  const textHtml = computed<string | null>(() => {
    // A two-sided card seen from its back shows its back alone: its front's text is not known yet
    // (an unrevealed place's forced effect), even where the back prints none.
    const back = flipped.value && dbCard.value?.double_sided
    const raw = back ? dbCard.value?.back_text ?? null : (flipped.value ? dbCard.value?.back_text : undefined) ?? dbCard.value?.text ?? dbCard.value?.real_text ?? null
    if (!raw || !raw.trim()) return null
    return replaceArkhamDbText(raw).replace(/\n/g, '<br />')
  })
  // HTML, as textHtml: flavor carries <i>, <cite> and runes too.
  const flavor = computed<string | null>(() => {
    const raw = flipped.value && dbCard.value?.double_sided ? dbCard.value?.back_flavor ?? null : (flipped.value ? dbCard.value?.back_flavor : undefined) ?? dbCard.value?.flavor ?? null
    return raw && raw.trim() ? replaceArkhamDbText(raw.trim()).replace(/\n/g, '<br />') : null
  })

  return { cleanCode, dbCard, title, subname, typeLabel, traits, textHtml, flavor }
}
