import type { Agenda } from '@/arkham/types/Agenda'

/* Errata that applies only to an agenda's back, so it is shown while the agenda is
 * flipped and not before. Keyed by agenda id; the overlay picks it up from
 * `data-errata`. The map holds i18n keys rather than translations so the lookup
 * stays with the caller's `t` — campaign messages load lazily, and translating at
 * setup time would bake in the raw key whenever the scenario's file has not
 * arrived yet. Shared by Agenda.vue and the top bar's agenda banner. */
const BACK_ERRATA_KEYS: Record<string, string> = {
  c11691b: 'theDrownedCity.theDoomOfArkhamPartII.errata.theFinalSeal',
}

export function agendaBackErrataKey(agenda: Agenda): string | null {
  if (!agenda.flipped) return null
  return BACK_ERRATA_KEYS[agenda.id] ?? null
}
