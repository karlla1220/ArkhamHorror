import { resolvedSideArt } from '@/arkham/cardImages'
import { cardImg, imgsrc } from '@/arkham/helpers'
import { type Card, asCardCode, cardImage, toCardContents } from '@/arkham/types/Card'
import type { CardDef } from '@/arkham/types/CardDef'

/* The agenda or act deck as the stack indicator shows it: completed, current and remaining cards,
 * grouped by stage. Shared by Agenda.vue / Act.vue (mobile drawer) and the top bar's banners. */

export type StackIndicatorGroup = {
  label: string
  state: 'completed' | 'current' | 'remaining'
  images: {
    src: string
    // The side this card was resolved on. Completed cards default to it, because
    // side A is the face you already looked at for a whole phase and side B is
    // the one that flashed past on advance.
    back?: string
    current?: boolean
    passed?: boolean
  }[]
}

export interface DeckStack {
  groups: StackIndicatorGroup[]
  /** Cards still to come, without the current one (the stack may list it). */
  remaining: Card[]
  completed: Card[]
}

type StackGroup = StackIndicatorGroup & {
  stage: number | null
  titles: Set<string>
  firstIndex: number
}

// The face a completed act/agenda was resolved on, so the popover can offer the
// side that only ever flashed past on advance.
function resolvedSideImage(card: Card): string {
  const art = toCardContents(card).art || asCardCode(card).replace(/^c/, '')
  return cardImg(resolvedSideArt(art))
}

// cardDefs is every card (~16k): looked up by code once per list, not scanned per card.
const defsIndex = new WeakMap<readonly CardDef[], Map<string, CardDef>>()
function defsByCode(cardDefs: readonly CardDef[]): Map<string, CardDef> {
  let index = defsIndex.get(cardDefs)
  if (!index) {
    index = new Map()
    // The first def wins, as Array.find did.
    for (const def of cardDefs) if (!index.has(def.cardCode)) index.set(def.cardCode, def)
    defsIndex.set(cardDefs, index)
  }
  return index
}

export function deckStack(
  kind: 'Agenda' | 'Act',
  current: { id: string; step: number; image: string },
  completed: Card[],
  remainingStack: Card[],
  cardDefs: readonly CardDef[],
): DeckStack {
  const remaining = remainingStack.filter((c) => asCardCode(c) !== current.id)
  const byCode = defsByCode(cardDefs)
  const cardDefFor = (code: string) => byCode.get(code) ?? byCode.get(code.replace(/^c/, ''))
  const cardStage = (code: string): number | null => cardDefFor(code)?.stage ?? null
  // Cards sharing a stage are usually branch alternatives (only one of "All In" /
  // "Fold" is ever played), so they share a pip. Same-stage cards that also share
  // a title are variant printings of that card — Lost Quantum shuffles three
  // versions of agenda 1 into its deck and plays each in turn — so those get a
  // pip each.
  const cardTitle = (code: string): string => cardDefFor(code)?.name.title ?? code

  const groups: StackGroup[] = []
  const addToGroup = (
    code: string,
    fallbackKey: string,
    fallbackStage: number | null,
    image: StackIndicatorGroup['images'][number],
    preferredState: StackIndicatorGroup['state'],
    firstIndex: number,
  ) => {
    const stage = cardStage(code) ?? fallbackStage
    const title = cardTitle(code)
    const group = groups.find((g) =>
      stage !== null ? g.stage === stage && !g.titles.has(title) : g.label === fallbackKey,
    )
    if (group) {
      group.images.push(image)
      group.titles.add(title)
      if (preferredState === 'current') group.state = 'current'
      return
    }
    groups.push({
      label: stage === null ? fallbackKey : `${kind} ${stage}`,
      stage,
      titles: new Set([title]),
      firstIndex,
      state: preferredState,
      images: [image],
    })
  }

  completed.forEach((card, i) => {
    addToGroup(
      asCardCode(card),
      `${kind} ${i + 1}`,
      null,
      { src: imgsrc(cardImage(card)), back: resolvedSideImage(card), passed: true },
      'completed',
      i,
    )
  })
  addToGroup(current.id, `${kind} ${current.step}`, current.step, { src: current.image, current: true }, 'current', completed.length)
  remaining.forEach((card, i) => {
    addToGroup(
      asCardCode(card),
      `${kind} ${completed.length + i + 2}`,
      null,
      { src: imgsrc(cardImage(card)) },
      'remaining',
      completed.length + i + 1,
    )
  })

  const sorted = groups.sort((a, b) => {
    if (a.stage !== null && b.stage !== null && a.stage !== b.stage) return a.stage - b.stage
    return a.firstIndex - b.firstIndex
  })
  return { groups: sorted, remaining, completed }
}
