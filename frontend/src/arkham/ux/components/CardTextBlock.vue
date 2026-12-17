<script setup lang="ts">
import { computed, nextTick, onMounted, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LineIcon from '@/arkham/ux/components/LineIcon.vue'
import { cardImage } from '@/arkham/cardImages'
import { useCardText } from '@/arkham/composables/useCardText'

/* A target's card as words (the target sheet's head): a small picture, its kind, and its
 * translated text, the long kind cut to a few lines behind 더보기. The words lead because a
 * card's picture may be the untranslated printing; a press on the picture opens the card
 * view for the picture itself. A card read from its back (an unrevealed place) shows its
 * back alone (useCardText). */
const props = withDefaults(defineProps<{ code: string; flipped?: boolean }>(), { flipped: false })
const emit = defineEmits<{ view: [] }>()
const { t } = useI18n()
const text = useCardText(toRef(props, 'code'), toRef(props, 'flipped'))
const image = computed(() => cardImage(text.cleanCode.value, props.flipped ? 'b' : ''))
const kind = computed(() => [text.typeLabel.value, text.traits.value].filter(Boolean).join(' · '))

// Cut to its first lines only when it is longer than that; a press opens the rest.
const body = ref<HTMLElement | null>(null)
const long = ref(false)
const open = ref(false)
async function measure() {
  open.value = false
  await nextTick()
  const el = body.value
  long.value = Boolean(el && el.scrollHeight > el.clientHeight + 2)
}
onMounted(measure)
watch(() => [props.code, props.flipped], measure)
</script>

<template>
  <div class="ctb">
    <button type="button" class="ctb__thumb" :aria-label="t('hud.cardSheet.view')" @click="emit('view')">
      <img :src="image" alt="" draggable="false" />
      <span class="ctb__zoom"><LineIcon name="zoom" /></span>
    </button>
    <div class="ctb__words">
      <span v-if="kind" class="ctb__kind">{{ kind }}</span>
      <div ref="body" class="ctb__body" :class="{ 'ctb__body--cut': !open }">
        <div v-if="text.textHtml.value" class="ctb__rules" v-html="text.textHtml.value" />
        <p v-if="text.flavor.value" class="ctb__flavor" v-html="text.flavor.value" />
      </div>
      <button v-if="long && !open" type="button" class="ctb__more" @click="open = true">{{ t('hud.cardSheet.more') }} ▾</button>
    </div>
  </div>
</template>

<style scoped>
.ctb {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}
.ctb__thumb {
  position: relative;
  padding: 0;
  border: 0;
  background: none;
  cursor: zoom-in;
}
.ctb__thumb img {
  display: block;
  width: 44px;
  border-radius: 4px;
}
.ctb__zoom {
  position: absolute;
  right: -6px;
  bottom: -6px;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #0b0e15;
  border: 1px solid rgba(243, 217, 153, 0.6);
  color: var(--gothic-gold-bright);
  font-size: 11px;
}
.ctb__words {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ctb__kind {
  font-size: 12px;
  color: rgba(234, 223, 198, 0.65);
}
.ctb__body {
  padding-left: 9px;
  border-left: 2px solid color-mix(in oklch, var(--usable) 45%, transparent);
  font-size: 13.5px;
  line-height: 1.5;
  color: #eadfc6;
  word-break: keep-all;
}
/* About three lines; the rest behind 더보기. */
.ctb__body--cut {
  max-height: 4.6em;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(#000 62%, transparent);
  mask-image: linear-gradient(#000 62%, transparent);
}
.ctb__flavor {
  margin: 3px 0 0;
  font-size: 12.5px;
  font-style: italic;
  color: rgba(234, 223, 198, 0.65);
}
.ctb__more {
  align-self: flex-start;
  padding: 0 0 0 11px;
  border: 0;
  background: none;
  color: var(--gothic-gold-bright);
  font-size: 12.5px;
  cursor: pointer;
}
</style>
