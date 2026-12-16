// Curtain Call, act 1: Roland draws Whispers in Your Head (Dismay), a Peril, Hidden treachery whose
// revelation puts it into his hand. It stands in the hand's fan as a hand card does: the same width,
// inside the hand area, the fan's --fan-* style on its slot, and no ability button left hanging
// under it on a phone (its ability goes to the card's own menu). It is Hidden: the other seats
// are not shown its reveal and never see its face. A reload of Roland's window shows the same.
// Its →→ (discard it) is lit in the threat colour, not the gold of his own cards, and a press
// on it opens its choices as a hand card with an ability does (a finger: the card view; a mouse:
// the action list beside it), the discard a row there (no ability button on or under the card).
import { id, answerCard } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'curtain-call-3p.json'

const WHISPERS = id(81)
const CODE = '03084a'

export async function setup({ engine }) {
  await engine.raw(debug.createCard(WHISPERS, CODE))
  await engine.raw(debug.toEncounterTop(WHISPERS))
}

// The card's slot in the fan, measured against a player card in the same hand.
const inFan = (c) =>
  c.page('roland').evaluate((cardId) => {
    const slot = document.querySelector(`.hand-fan > .card-container[data-index="${cardId}"]`)
    if (!slot) return 'not in the fan'
    const card = slot.querySelector('.treachery .card')
    const other = document.querySelector('.hand-fan > .card-container .card.in-hand')
    const area = document.querySelector('.hand-area')?.getBoundingClientRect()
    if (!card || !other || !area) return 'no treachery card, hand card or hand area'
    const r = card.getBoundingClientRect()
    return {
      // Layout widths: the fan turns and scales each slot, so the boxes on screen differ.
      width: card.offsetWidth, handWidth: other.offsetWidth,
      // How far the card stands above the hand area's top edge (the fan lifts the middle card a little).
      above: Math.round(area.top - r.top),
      fanStyle: (slot.getAttribute('style') ?? '').includes('--fan-dx'),
      // Ability buttons beside the face (the grey box that hung under it): none on any device,
      // its ability is a row of its choices.
      looseButtons: slot.querySelectorAll('.treachery > .button').length,
    }
  }, WHISPERS)

const faceShown = (c, seat) => c.page(seat).evaluate((code) => document.querySelectorAll(`img[src*="${code}"]`).length, CODE)

export const steps = [
  {
    name: "Roland's turn in act 1: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Roland draws Whispers in Your Head → the engine puts it hidden in his hand; only his window reveals it',
    run: async (c) => {
      await c.engine.raw(debug.drawEncounter('c01001'))
      await c.until('Whispers hidden in Roland\'s hand', async () => {
        const t = Object.values((await c.engine.get()).treacheries).find((t) => t.cardId === WHISPERS)
        return (t?.placement.tag === 'HiddenInHand' && t.placement.contents === 'c01001') || JSON.stringify(t?.placement ?? 'no treachery')
      }, 20000)
      // The drawer's window reveals it and closes the reveal with 계속.
      await c.until("Roland's reveal", async () => (await c.read('roland')).surfaces.some((x) => x.kind === 'cardReveal' && x.label.includes('머릿속의 속삭임')) || JSON.stringify((await c.read('roland')).surfaces), 20000)
      // Hidden: the drawer takes it "without revealing it". The engine sends a treachery's
      // revelation as GameCardOnly naming the drawer; for a Hidden card only that seat shows it.
      await c.sleep(1500) // where the other windows would show it, it comes a moment after the drawer's
      const others = []
      for (const n of ['daisy', 'wendy']) {
        if ((await c.read(n)).surfaces.some((x) => x.kind === 'cardReveal')) others.push(n)
      }
      if (others.length) throw new Error(`the Hidden card's reveal is shown to ${others.join(', ')}`)
      for (const n of c.names) {
        const ok = c.page(n).locator('.crf-backdrop .crf-continue-btn')
        if (await ok.count()) await c.press(ok.first())
        if (!c.touch) await c.page(n).mouse.move(2, 898) // off the board: 계속 stood over the hand, whose hover preview would cover it
      }
      await c.decides('roland')
      return 'the reveal in Roland\'s window only'
    },
  },
  {
    name: "Whispers stands in Roland's fan as a hand card does: same width, in the hand area, the fan's style, no loose button",
    shot: 'in-hand',
    run: async (c) => {
      // The card flies from the reveal to its slot (a view transition); measure once it has landed.
      await c.until('the flight to the hand to end', async () =>
        !(await c.page('roland').evaluate(() => document.documentElement.matches(':active-view-transition'))) || 'in flight')
      const got = await c.until('Whispers in the fan', async () => {
        const f = await inFan(c)
        if (typeof f === 'string') return f
        return (Math.abs(f.width - f.handWidth) <= 2 && f.above < 40 && f.fanStyle && f.looseButtons === 0) || JSON.stringify(f)
      }, 20000)
      return `width ${got.width} (a hand card ${got.handWidth}), ${got.above}px above the hand area, fan style, no ability button`
    },
  },
  {
    name: 'Hidden, once the reveals are closed: Daisy and Wendy see its face nowhere',
    run: async (c) => {
      for (const n of ['daisy', 'wendy']) {
        const shown = await faceShown(c, n)
        if (shown) throw new Error(`${n}'s window shows ${shown} images of ${CODE}`)
      }
      return 'no face in the other windows'
    },
  },
  {
    name: "Roland's reload shows the same, Whispers still in its fan place",
    run: async (c) => {
      await c.reloadSame('roland')
      const f = await inFan(c)
      if (typeof f === 'string' || Math.abs(f.width - f.handWidth) > 2 || f.above >= 40 || !f.fanStyle) throw new Error(JSON.stringify(f))
      return `same screen; width ${f.width}, ${f.above}px above the hand area`
    },
  },
  {
    name: 'Its →→ is lit in the threat colour; a press opens its choices (a finger: the card view; a mouse: the action list beside it), and the discard row spends 2 actions',
    shot: 'choices',
    run: async (c) => {
      const p = c.page('roland')
      const card = (q) => q.locator(`.hand-fan > .card-container[data-index="${WHISPERS}"] .treachery .card`)
      const mark = await card(p).evaluate((el) => {
        const threat = getComputedStyle(document.documentElement).getPropertyValue('--threat').trim()
        const probe = document.createElement('i')
        probe.style.color = threat
        document.body.append(probe)
        const want = getComputedStyle(probe).color
        probe.remove()
        return { lit: el.classList.contains('treachery--can-interact'), border: getComputedStyle(el).borderTopColor, want }
      })
      if (!mark.lit || mark.border !== mark.want) throw new Error(`mark ${JSON.stringify(mark)}`)
      const before = (await c.engine.get()).investigators.c01001.remainingActions
      if (c.touch) {
        await answerCard(c, 'roland', card)
      } else {
        await c.press(card(p))
        const row = p.locator('.action-picker-backdrop .wide-tile')
        await c.until('the action list beside it', async () => (await row.count()) === 1 || `${await row.count()} rows`)
        await c.answer('roland', () => row.first())
      }
      await c.until('Whispers discarded', async () => {
        const g = await c.engine.get()
        const t = Object.values(g.treacheries).find((t) => t.cardId === WHISPERS)
        return (!t && g.investigators.c01001.remainingActions === before - 2) || `treachery ${JSON.stringify(t?.placement ?? null)}, actions ${before} → ${g.investigators.c01001.remainingActions}`
      }, 20000)
      return `lit ${mark.border}; discarded for 2 actions (${before} → ${before - 2})`
    },
  },
]
