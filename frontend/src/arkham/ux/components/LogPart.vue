<script lang="ts" setup>
/* One piece of a log entry's sentence.
 *
 * Replaces the regex-and-h() render function in GameMessage.vue. Parts arrive
 * already parsed, so this is a plain template -- and a LogI18n part renders
 * through <i18n-t>, which is what finally lets a localized sentence carry card
 * chips. The old system made you pick one or the other, which is why most log
 * lines were hardcoded English.
 */
import { computed } from 'vue'
import { cardArt, cardImage, portraitThumb, sealArtCrop, thumbOf } from '@/arkham/cardImages'
import { chaosTokenImage } from '@/arkham/types/ChaosToken'
import { useDbCardStore } from '@/stores/dbCards'
import { logRefName as sharedRefName } from '@/arkham/logRefName'
import type { LogPart, LogRef } from '@/arkham/types/GameLog'
import { formatKey, logKeyTitle } from '@/arkham/types/Log'
import { investigatorClass, splitRunes, type CssClassFlags, type RuneSegment } from '@/arkham/helpers'
import { useI18n } from 'vue-i18n'
import { renderLogPart } from '@/arkham/logTranscript'

const props = defineProps<{ part: LogPart }>()

const dbCards = useDbCardStore()
const { t, locale } = useI18n()

/* What a slot reads as, so a Korean particle after it can pick 을 or 를
 * (see resolveJosaNodes). Only Korean needs it. */
function josaText(value: LogPart): string | undefined {
  return String(locale.value).startsWith('ko') ? renderLogPart(value, { t, dbCards }) : undefined
}

/* Skill glyphs come from the global classes in styles/icons.css, named
 * "<skill>-icon" as Investigator.vue and HistoryPanel.vue spell them. The
 * template renders that class rather than carrying its own glyph set. */

/* The name to show: see logRefName, which the transcript export shares. */
function refName(ref: LogRef): string {
  return sharedRefName(ref, dbCards)
}

/* The art to show on hover. Prefers the specific copy, then the printed code,
 * and honours faceDown -- which the server now resolves, rather than the
 * renderer reaching into game state mid-render as it used to. */
/* An investigator's name takes their class colour, the way the rest of the app
   tints an investigator. Only investigators: a location or an enemy has no
   class, and every other ref kind already has a colour of its own below. */
function refClass(ref: LogRef): CssClassFlags {
  if (ref.kind !== 'RefInvestigator' || !ref.cardCode) return {}
  return investigatorClass(cardArt(ref.cardCode))
}

function refImageId(ref: LogRef): string | undefined {
  if (ref.cardCode) return cardArt(ref.cardCode, ref.faceDown ? 'b' : '')
  return ref.cardId ?? ref.entityId ?? undefined
}

/* Resolve the card's actual type when the backend sends a generic RefCard (draws, plays,
 * discards): without this, an enemy card referenced as RefCard crops the top text box
 * instead of its bottom illustration and loses its crimson semantic tone. */
function refCardType(ref: LogRef): string | null {
  if (ref.kind === 'RefCard' && ref.cardCode) {
    return dbCards.getDbCard(cardArt(ref.cardCode))?.type_code ?? null
  }
  const kind = ref.kind.slice(3).toLowerCase()
  return kind || null
}

/* A card ref carries a miniature sepia-rimmed seal (a round portrait for an investigator)
 * beside its underlined name. */
function refThumb(ref: LogRef, type: string | null): { src: string; round: boolean; crop: string } | null {
  if (!ref.cardCode) return null
  if (ref.kind === 'RefInvestigator') return { src: portraitThumb(ref.cardCode, '', 60), round: true, crop: '' }
  return {
    src: thumbOf(cardImage(ref.cardCode, ref.faceDown ? 'b' : ''), 150),
    round: false,
    crop: sealArtCrop(type, ref.cardCode),
  }
}

/* Glue the miniature seal to the first visible character (plus any leading rune) inside a
 * nowrap lead span so the seal can never orphan alone at a line end, while keeping the
 * rest of the ref pure inline so Korean particles stay attached and long names wrap cleanly. */
function splitLeadSegments(name: string): { lead: RuneSegment[]; rest: RuneSegment[] } {
  const segs = splitRunes(name)
  const lead: RuneSegment[] = []
  const rest: RuneSegment[] = []
  let locked = false
  for (const seg of segs) {
    if (locked) {
      rest.push(seg)
      continue
    }
    if (seg.text === undefined) {
      lead.push(seg)
      continue
    }
    const chars = Array.from(seg.text)
    const firstNonSpace = chars.findIndex((ch) => !/\s/.test(ch))
    if (firstNonSpace === -1) {
      lead.push(seg)
      continue
    }
    lead.push({ text: chars.slice(0, firstNonSpace + 1).join('') })
    const tail = chars.slice(firstNonSpace + 1).join('')
    if (tail) rest.push({ text: tail })
    locked = true
  }
  return { lead, rest }
}

const refView = computed(() => {
  if (props.part.tag !== 'LogRefPart') return null
  const ref = props.part.contents
  const type = refCardType(ref)
  const thumb = refThumb(ref, type)
  const name = refName(ref)
  const { lead, rest } = thumb ? splitLeadSegments(name) : { lead: [], rest: splitRunes(name) }
  return {
    kind: ref.kind,
    type,
    investigatorClass: refClass(ref),
    imageId: refImageId(ref),
    thumb,
    lead,
    rest,
  }
})

const i18nKey = computed(() =>
  props.part.tag === 'LogI18n' ? props.part.contents[0] : '',
)
const i18nVars = computed(() =>
  props.part.tag === 'LogI18n' ? props.part.contents[1] : {},
)

/* A `count` variable drives pluralization, matching the backend's `countVar`.
 * vue-i18n needs the number on the component, not just among the slots, or a
 * message written with `|` branches never picks one. Null when there is no
 * count, so a non-plural message is unaffected. */
const hasVars = computed(() => Object.keys(i18nVars.value).length > 0)

const plural = computed(() => {
  const count = i18nVars.value['count']
  return count?.tag === 'LogNumber' ? count.contents : null
})
</script>

<template>
  <!-- Rune glyphs render as elements, so any text that can carry one is split
       into segments rather than interpolated whole. See `splitRunes`: a card
       name arrives from card data, so `v-html` is not a trade worth making. -->
  <span v-if="part.tag === 'LogText'"
    ><template v-for="(seg, i) in splitRunes(part.contents)" :key="i"
      ><i v-if="seg.rune" class="log-rune" :class="`rune-${seg.rune}`" /><template v-else>{{
        seg.text
      }}</template></template
    ></span
  >

  <!-- No variables: plain text. Nesting an <i18n-t> inside another one's slot
       leaves the outer placeholder unsubstituted, so a leaf i18n part must not
       render as a component. -->
  <span v-else-if="part.tag === 'LogI18n' && !hasVars">{{ $t(i18nKey) }}</span>

  <i18n-t
    v-else-if="part.tag === 'LogI18n'"
    :keypath="i18nKey"
    :plural="plural ?? undefined"
    tag="span"
    scope="global"
  >
    <template v-for="(value, name) in i18nVars" #[name] :key="name">
      <LogPart :part="value" :data-josa-text="josaText(value)" />
    </template>
  </i18n-t>

  <span
    v-else-if="refView"
    class="log-ref"
    :class="[
      `log-ref--${refView.kind}`,
      refView.type && `log-ref--type-${refView.type}`,
      refView.investigatorClass,
      { 'log-ref--chip': refView.thumb },
    ]"
    :data-image-id="refView.imageId"
    ><span v-if="refView.thumb" class="log-ref__lead"
      ><span
        class="card-chip-thumb"
        :class="{ 'card-chip-thumb--round': refView.thumb.round }"
        aria-hidden="true"
        ><img
          :src="refView.thumb.src || undefined"
          alt=""
          :class="{ 'card-token-art': !refView.thumb.round }"
          :style="{ '--art-crop': refView.thumb.crop, '--art-zoom': '1.9' }"
          draggable="false" /></span
      ><span v-if="refView.lead.length" class="log-ref__name"
        ><template v-for="(seg, i) in refView.lead" :key="i"
          ><i v-if="seg.rune" class="log-rune" :class="`rune-${seg.rune}`" /><template v-else>{{
            seg.text
          }}</template></template
        ></span
      ></span
    ><span v-if="refView.rest.length" class="log-ref__name"
      ><template v-for="(seg, i) in refView.rest" :key="i"
        ><i v-if="seg.rune" class="log-rune" :class="`rune-${seg.rune}`" /><template v-else>{{
          seg.text
        }}</template></template
      ></span
    ></span
  >

  <span v-else-if="part.tag === 'LogNumber'" class="log-num">{{ part.contents }}</span>

  <span
    v-else-if="part.tag === 'LogDelta'"
    class="log-delta"
    :class="part.contents < 0 ? 'log-delta--down' : 'log-delta--up'"
    >{{ part.contents < 0 ? '−' : '+' }}{{ Math.abs(part.contents) }}</span
  >

  <img
    v-else-if="part.tag === 'LogToken'"
    class="log-token"
    :src="chaosTokenImage(part.contents)"
    :alt="part.contents"
    width="23"
  />

  <i v-else-if="part.tag === 'LogIcon'" class="log-icon" :class="`${part.contents}-icon`" />

  <!-- The key's own i18n path and humanised fallback both come from the campaign
       log's own helpers, so a recorded entry reads the same here as it does on
       that screen. -->
  <span v-else-if="part.tag === 'LogCampaignKey'">{{
    logKeyTitle(formatKey(part.contents), $t)
  }}</span>

  <!-- The locale joins the list, so "a, b, and c" is not built server-side. -->
  <span v-else-if="part.tag === 'LogList'">
    <template v-for="(item, i) in part.contents" :key="i">
      <span v-if="i > 0">{{
        i === part.contents.length - 1 ? $t('log.listLast') : $t('log.listSeparator')
      }}</span>
      <LogPart :part="item" />
    </template>
  </span>
</template>

<style scoped>
/* Journal Ink & Seal: inline card/entity references read as illustrated prose marginalia
   (antique ink, fine underline beneath the text only, and a miniature sepia-rimmed seal)
   rather than boxed chat-app mention pills. Pure `display: inline` keeps Korean particles
   attached and lets long card names wrap cleanly across lines. */
.log-ref {
  --ref-ink: #f2e2be;
  --ref-rule: rgba(208, 180, 124, 0.56);
  --ref-ring: rgba(208, 180, 124, 0.68);
  --ref-glow: color-mix(in oklch, var(--usable) 38%, transparent);

  display: inline;
  color: var(--ref-ink);
  font-weight: 700;
  cursor: pointer;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.72);
  transition: color 120ms ease;
}

.log-ref__lead {
  white-space: nowrap;
}

.log-ref__name {
  text-decoration-line: underline;
  text-decoration-color: var(--ref-rule);
  text-decoration-thickness: 1px;
  text-underline-offset: 0.24em;
  text-decoration-skip-ink: auto;
  transition: text-decoration-color 120ms ease;
}

.log-ref .card-chip-thumb {
  position: relative;
  width: clamp(14px, 1.24em, 26px);
  height: clamp(14px, 1.24em, 26px);
  margin-right: 0.28em;
  border-radius: 2px;
  vertical-align: -0.24em;
  box-shadow:
    0 0 0 1px var(--ref-ring),
    0 1px 3px rgba(0, 0, 0, 0.82);
  filter: sepia(0.16) contrast(1.06);
  transition: box-shadow 120ms ease, filter 120ms ease;
}

.log-ref .card-chip-thumb--round {
  border-radius: 50%;
}

.log-ref .card-chip-thumb::after {
  content: '';
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 4px rgba(0, 0, 0, 0.65);
  pointer-events: none;
}

.log-ref:hover {
  color: var(--hovered);
}

.log-ref:hover .log-ref__name {
  text-decoration-color: var(--usable);
  text-decoration-thickness: 1.5px;
}

.log-ref:hover .card-chip-thumb {
  box-shadow:
    0 0 0 1px var(--usable),
    0 0 8px var(--ref-glow),
    0 1px 3px rgba(0, 0, 0, 0.82);
  filter: sepia(0) contrast(1.08);
}

/* Muted antique ink tones that clear WCAG AA (4.5:1+) on every surface a log ref can land
   on: the dark log panel, group blocks, green pass / red fail bands, playing highlights,
   Record entries, and the obsidian playback modal. The olive pass band is the binding case. */
.log-ref--RefInvestigator {
  --ref-ink: #f2e2be;
  --ref-rule: rgba(212, 184, 128, 0.6);
  --ref-ring: rgba(212, 184, 128, 0.72);
}
.log-ref--RefInvestigator.guardian {
  --ref-ink: #b8d8f4;
  --ref-rule: rgba(136, 184, 224, 0.62);
  --ref-ring: rgba(136, 184, 224, 0.72);
}
.log-ref--RefInvestigator.seeker {
  --ref-ink: #f4cfa0;
  --ref-rule: rgba(224, 168, 92, 0.64);
  --ref-ring: rgba(224, 168, 92, 0.74);
}
.log-ref--RefInvestigator.rogue {
  --ref-ink: #b8ddb4;
  --ref-rule: rgba(144, 198, 138, 0.6);
  --ref-ring: rgba(144, 198, 138, 0.7);
}
.log-ref--RefInvestigator.mystic {
  --ref-ink: #dcc4f2;
  --ref-rule: rgba(182, 144, 222, 0.64);
  --ref-ring: rgba(182, 144, 222, 0.74);
}
.log-ref--RefInvestigator.survivor {
  --ref-ink: #f5bcc0;
  --ref-rule: rgba(224, 134, 140, 0.64);
  --ref-ring: rgba(224, 134, 140, 0.74);
}
.log-ref--RefInvestigator.neutral {
  --ref-ink: #e8e0cf;
  --ref-rule: rgba(200, 194, 180, 0.56);
  --ref-ring: rgba(200, 194, 180, 0.68);
}

.log-ref--RefLocation,
.log-ref--type-location {
  --ref-ink: #bdd8ea;
  --ref-rule: rgba(148, 186, 212, 0.62);
  --ref-ring: rgba(148, 186, 212, 0.68);
}

.log-ref--RefLocation .log-ref__name,
.log-ref--type-location .log-ref__name {
  text-decoration-style: dotted;
  text-decoration-thickness: 1.4px;
}

.log-ref--RefEnemy,
.log-ref--type-enemy {
  --ref-ink: #f3b8b0;
  --ref-rule: rgba(208, 86, 76, 0.76);
  --ref-ring: rgba(208, 86, 76, 0.8);
}

.log-ref--RefTreachery,
.log-ref--type-treachery {
  --ref-ink: #dec9f0;
  --ref-rule: rgba(168, 126, 202, 0.66);
  --ref-ring: rgba(168, 126, 202, 0.72);
}

@media (prefers-reduced-motion: reduce) {
  .log-ref,
  .log-ref__name,
  .log-ref .card-chip-thumb {
    transition: none;
  }
}

.log-num {
  font-variant-numeric: tabular-nums;
}

.log-delta {
  font-variant-numeric: tabular-nums;
  padding: 0 3px;
  border-radius: 3px;
}

.log-delta--up { color: #a8d06a; background: rgba(135, 156, 90, 0.18); }
.log-delta--down { color: #e39b94; background: rgba(174, 66, 54, 0.2); }

.log-icon {
  font-style: normal;
}

/* The glyph comes from the global .rune-* classes (styles/icons.css), which draw
   it in :before -- this only has to undo the <i> italic and keep it on the text
   baseline so a rune inside a card name sits level with the name. */
.log-rune {
  font-style: normal;
  vertical-align: baseline;
}

img.log-token {
  display: inline-block;
  vertical-align: text-top;
}
</style>
