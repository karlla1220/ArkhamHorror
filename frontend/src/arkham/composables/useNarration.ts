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
/* The passage as read: without its struck-out entries (FormattedEntry's `.invalid`, an
 * option not taken, with any list nested under it), which show greyed but are not the story. */
function spokenText(root: HTMLElement): string {
  const struck = '.invalid, li:has(> .invalid)'
  if (!root.querySelector(struck)) return root.innerText
  const copy = root.cloneNode(true) as HTMLElement
  copy.querySelectorAll(struck).forEach((n) => n.remove())
  // innerText keeps paragraph breaks only on a rendered element: lay the copy out off screen,
  // beside the original so its scoped styles still apply.
  copy.style.cssText = 'position:fixed;left:-10000px;top:0;width:600px'
  root.after(copy)
  try {
    return copy.innerText
  } finally {
    copy.remove()
  }
}

export function useNarration(el: Ref<HTMLElement | null>, passage: () => unknown) {
  const { locale } = useI18n()
  let open = false

  async function narrate() {
    if (!open || !narrationEnabled()) return stopSpeaking()
    await nextTick()
    if (el.value) speak(spokenText(el.value), locale.value)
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
