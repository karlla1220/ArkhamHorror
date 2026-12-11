import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

/* What each seat is looking at: the card its overlay is showing, passed around the
 * room over the game socket (a Focus message the server hands on as it came, nothing
 * stored). Not the pointer, only the card, so it means the same on every screen.
 * Nothing but this display may ride on it: it is gone on reload, so another seat's UI
 * (closing a reveal, holding a question) must never wait on a Focus message. */

export interface FocusTarget {
  /** The card image the seat's overlay shows. */
  image: string
  /** The board entity it belongs to, when there is one. */
  entityId: string | null
  /** The art id the hovered element names (data-image-id / data-card-code), when it does:
   *  a choice tile has no entity, but says which card it is. */
  art: string | null
  /** The card's code, to name it. */
  code: string | null
}

export interface FocusMessage {
  tag: 'Focus'
  playerId: string
  target: FocusTarget | null
}

interface SharedFocus {
  /** Other seats' focus, by player id. */
  peers: Ref<Record<string, FocusTarget>>
  /** This seat's own, as it is right now (not paced): its overlay is up. */
  local: Ref<FocusTarget | null>
  report: (target: FocusTarget | null) => void
  receive: (message: FocusMessage) => void
}

const key: InjectionKey<SharedFocus> = Symbol('sharedFocus')
// Pacing only: a card passed over on the way to another is not sent.
const DWELL_MS = 200

export function provideSharedFocus(send: (data: string) => void, playerId: () => string | null): SharedFocus {
  const peers = ref<Record<string, FocusTarget>>({})
  const local = ref<FocusTarget | null>(null)
  let sent = 'null'
  let timer: number | null = null

  function report(target: FocusTarget | null) {
    local.value = target
    if (timer !== null) window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      timer = null
      const me = playerId()
      const body = JSON.stringify(target)
      if (!me || body === sent) return
      sent = body
      send(JSON.stringify({ tag: 'Focus', playerId: me, target } satisfies FocusMessage))
    }, DWELL_MS)
  }

  function receive(message: FocusMessage) {
    if (message.playerId === playerId()) return
    const next = { ...peers.value }
    if (message.target) next[message.playerId] = message.target
    else delete next[message.playerId]
    peers.value = next
  }

  const store = { peers, local, report, receive }
  provide(key, store)
  return store
}

export function useSharedFocus(): SharedFocus | null {
  return inject(key, null)
}
