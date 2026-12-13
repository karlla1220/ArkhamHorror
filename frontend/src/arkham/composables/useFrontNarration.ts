import { computed, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Game } from '@/arkham/types/Game'
import { actCode, agendaCode } from '@/arkham/cardImages'
import { actIsBack, agendaIsBack } from '@/arkham/interpreter/agendaActAdvance'
import { storyOpen } from '@/arkham/music'
import { narrationEnabled, speak, speaking } from '@/arkham/narration'
import { useDbCardStore } from '@/stores/dbCards'

/* The agenda and act fronts read aloud, as background: a front not yet read on this page is
 * read in the investigation phase (the game's first one, or the next after it is put in play),
 * agendas then acts, title and story (`flavor`, never the rules). The back is read by the advance
 * spotlight (useNarration). It waits for silence and no story passage on screen, never cuts a
 * voice, and any passage cuts it; a cut front is not read again. A reload reads the fronts again:
 * "read" is this page's memory, so the same state sounds the same. A front without a story, or
 * whose Korean story is still English in the card data, is skipped. */
export function useFrontNarration(game: Ref<Game | null>) {
  const { locale } = useI18n()
  const dbCards = useDbCardStore()
  const read = new Set<string>()

  function story(code: string): { key: string; text: string } | null {
    const card = dbCards.getDbCard(code) ?? dbCards.getDbCard(code.replace(/[a-z]$/i, ''))
    const flavor = card?.flavor?.replace(/<[^>]+>|\[\[|\]\]/g, '').trim()
    if (!card || !flavor) return null
    if (locale.value.startsWith('ko') && !/[가-힣]/.test(flavor)) return null
    return { key: code, text: `${card.name}\n${flavor}` }
  }

  const fronts = computed(() => {
    const g = game.value
    if (!g || g.phase !== 'InvestigationPhase') return []
    const codes = [
      ...Object.values(g.agendas).filter((a) => !agendaIsBack(a)).map((a) => agendaCode(a)),
      ...Object.values(g.acts).filter((a) => !actIsBack(a)).map((a) => actCode(a)),
    ]
    return codes.map(story).filter((s) => s !== null)
  })

  watch([fronts, speaking, storyOpen], () => {
    if (speaking.value || storyOpen.value || !narrationEnabled()) return
    const unread = fronts.value.filter((f) => !read.has(f.key))
    if (!unread.length) return
    unread.forEach((f) => read.add(f.key))
    speak(unread.map((f) => f.text).join('\n'), locale.value)
  }, { immediate: true })
}
