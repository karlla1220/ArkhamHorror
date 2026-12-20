// A reveal with a question between it and the rest of its draw (round 47 D and A):
// Roland plays Foresight (1) on his own draw and names Paranoia, the weakness on top
// of his deck. The engine sends the reveal the moment the card is drawn, then stops
// on Foresight's choice (cancel it / draw normally) before the draw goes on.
//   - every window shows the reveal after the rows that came with it (the Foresight
//     play), never before them, and none loses it;
//   - only Roland's 계속 says a choice waits behind it (questionBehindReveal);
//   - a reload of Roland's window drops the reveal (an event) and shows the choice;
//   - drawing normally resolves Paranoia without a second reveal of it.
// `FILM=1` films Roland's window (foresight.webm).
import { id, surface, everyWindow, recordShown, shown, answerCard, logTail } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const FORESIGHT = id(951)
const PARANOIA = id(952)
const deckTop = (cardId, iid) => ({
  tag: 'DebugMoveCard',
  contents: [cardId, { tag: 'DebugCardDeck', contents: [{ tag: 'InvestigatorDeck', contents: iid }, 'DebugDeckTop'] }],
})

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(FORESIGHT, '08064'), debug.toHand(FORESIGHT, 'c01001'),
    debug.createCard(PARANOIA, '01097'), deckTop(PARANOIA, 'c01001'),
  ]) await engine.raw(m)
}

let film = null

export const steps = [
  {
    name: 'Roland: Draw → Foresight in the fast window → names Paranoia',
    run: async (c) => {
      await c.decides('roland')
      if (process.env.FILM) film = await c.window('roland', { video: true })
      await c.answer('roland', '[data-dock-category="draw"]')
      await c.until('the fast window', async () => !!surface(await c.read('roland'), 'triggers'))
      // On a phone the window stands over the hand: the card is its row there.
      if (c.touch) await c.answer('roland', (p) => p.locator('.trigger-window-stage .wide-tile', { hasText: '예견' }))
      else await answerCard(c, 'roland', (p) => p.locator('img.card--can-interact.in-hand').first())
      // The card to name: the choice window draws the engine's dropdown as rows.
      const paranoia = (p) => p.locator('.choice-modal-stage .wide-tile', { hasText: 'Paranoia' }).first()
      await c.until('the card to name', async () => (await paranoia(c.page('roland')).count()) > 0)
      await recordShown(c)
      await c.answer('roland', paranoia)
    },
  },
  {
    name: 'The reveal of Paranoia in every window after the Foresight rows; only Roland\'s 계속 says a choice waits',
    shot: 'reveal',
    run: async (c) => {
      await everyWindow(c, 'the reveal of 편집증', (s) => surface(s, 'cardReveal')?.label.includes('편집증'), 30000)
      const notes = []
      for (const n of c.names) {
        const seen = await shown(c, n)
        const at = seen.indexOf('reveal')
        if (at < 0 || !seen.slice(0, at).some((x) => x.includes('예견')))
          throw new Error(`${n}: the reveal is not after the Foresight rows: ${JSON.stringify(seen)}`)
        const cue = await c.page(n).locator('.crf-continue-btn--waiting').count()
        const text = (await c.page(n).locator('.crf-continue-btn').innerText()).trim()
        if ((n === 'roland') !== (cue === 1)) throw new Error(`${n}: cue ${cue} (${text})`)
        notes.push(`${n}: ${JSON.stringify(seen)} / "${text}"`)
      }
      return notes.join('<br>')
    },
  },
  {
    name: "Roland's reload: the reveal is gone (an event, not state); Foresight's choice it held back is up, the log tail names the play",
    shot: 'reload',
    run: async (c) => {
      // reloadSame does not fit: before the reload the reveal holds the choice back
      // (only playback may delay a question), after it the choice is up at once.
      await c.page('roland').reload()
      await c.page('roland').waitForSelector('.game-main', { timeout: 60000 })
      const after = await c.settled('roland')
      const kinds = after.surfaces.map((s) => s.kind)
      if (kinds.join() !== 'genericChoice') throw new Error(`after the reload: ${JSON.stringify(after.surfaces)}`)
      // The Korean card names load after the page: on a busy machine the row reads Foresight first.
      let tail
      await c.until('the log tail to name the play in Korean', async () => {
        tail = await logTail(c, 'roland', await c.settled('roland'))
        return tail.some((l) => l.includes('예견')) || JSON.stringify(tail)
      }, 10000)
      return `after reload: ${kinds}; log tail ${JSON.stringify(tail.slice(-2))}`
    },
  },
  {
    name: 'Daisy and Wendy close their reveal; Roland draws normally → Paranoia resolves, no second reveal',
    shot: 'resolved',
    run: async (c) => {
      for (const n of ['daisy', 'wendy']) await c.page(n).click('.crf-backdrop .crf-continue-btn')
      await recordShown(c)
      await c.answer('roland', (p) => p.locator('.gc-backdrop button, .gc-backdrop .wide-tile', { hasText: '평소대로' }).first())
      await c.decides('roland', 30000)
      await c.sleep(4000)
      const notes = []
      for (const n of c.names) {
        const seen = await shown(c, n)
        if (seen.includes('reveal')) throw new Error(`${n}: Paranoia revealed a second time: ${JSON.stringify(seen)}`)
        notes.push(`${n}: ${JSON.stringify(seen)}`)
      }
      if (film) notes.push(await film.stop('foresight'))
      const roland = (await c.engine.get()).investigators.c01001
      notes.push(`engine: Roland resources ${roland.tokens.find(([k]) => k === 'Resource')?.[1] ?? 0}`)
      await c.reloadSame('roland')
      return notes.join('<br>')
    },
  },
]
