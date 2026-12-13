import { nextTick, onBeforeUnmount, onMounted, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storyMusic } from '@/arkham/music'
import { NARRATION_KEY, narrationEnabled, speak, stopSpeaking } from '@/arkham/narration'
import { playSfx } from '@/arkham/sfx'

/* A story passage on screen, whichever surface shows it (StoryEntry for the campaign's
 * story screen, Question for a scenario's own Read, AgendaActAdvanceSpotlight for an act or
 * agenda's back): a page turns as it opens, the story
 * track plays while it is open (music.ts), and it is read aloud as the page renders it
 * (narration.ts), title and paragraphs. `passage` is null while no passage is shown;
 * a new one re-reads. */
export function useNarration(el: Ref<HTMLElement | null>, passage: () => unknown) {
  const { locale } = useI18n()
  let open = false

  async function narrate() {
    if (!open || !narrationEnabled()) return stopSpeaking()
    await nextTick()
    if (el.value) speak(el.value.innerText, locale.value)
  }
  function setOpen(next: boolean) {
    if (next === open) return
    open = next
    storyMusic(next)
    if (next) playSfx('page')
    else stopSpeaking()
  }
  function onSettingChange(event: Event) {
    if ((event as CustomEvent<{ key?: string }>).detail?.key === NARRATION_KEY) void narrate()
  }

  // By content: every game update hands over new objects, and a passage is re-read only when it changes.
  watch(
    () => {
      const p = passage()
      return p == null ? null : JSON.stringify(p)
    },
    (p) => {
      setOpen(p != null)
      void narrate()
    },
  )
  onMounted(() => {
    setOpen(passage() != null)
    void narrate()
    window.addEventListener('arkham-setting-change', onSettingChange)
  })
  onBeforeUnmount(() => {
    setOpen(false)
    window.removeEventListener('arkham-setting-change', onSettingChange)
  })
}
