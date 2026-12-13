# One game screen for phone and desktop

The phone and the desktop draw the same component tree. What differs by screen size
is layout, in CSS; what differs by input is how a card is reached (hover or tap).
Design mockups: the "Skill test mobile UI mockup" canvas.

## Two questions, one place each

| Question | Decides | Where |
|---|---|---|
| How wide is the screen? | where things go | `--layout-compact-max: 1100px` in `styles/tokens.css` (the board only; a fold opened sideways broke the desktop board at ~1000px); board CSS writes `@media (max-width: 1100px)`; JS: `useCompactLayout()` (`composables/useLayout.ts`) |
| How does the player point? | hover overlay vs tap-to-open card view | `useFinePointer()` = `(hover: hover) and (pointer: fine)` |

A tablet is the wide layout with touch input; there is no third case. `--layout-narrow-max: 1100px`
is the second width tier (focus stages shrink their side padding).

`@/arkham/isMobile` is being removed: ESLint (`no-restricted-imports`) blocks new imports;
the files that still use it are listed in `eslint.config.js`.

## Rules

- Surfaces and choice kinds come from the interpreter only (`hub.surface`, `kind`). No phone-only classification.
- The card view's buttons are `choicesForEntity(hub, id, cardId)`: the seat's choices that card is the source or target of. The desktop hover overlay may use the same selector.
- Screen state (hand open, card view open, swipe position) never changes what is asked or shown.
- Nothing is computed on screen that the backend did not say ("이대로면 1 차이로 실패" is out).

## Steps

Each step passes the e2e scenarios on both devices (`node harness/e2e/run.mjs <scenario> --device both`) and is committed.

1. One width boundary, and the input composable. e2e `--device desktop|phone|both`.
2. The skill test screen on a phone; the card view (`CardSheet.vue`).
3. The hand fan and the swipe composable.
4. The investigator row and the threat area.
5. Remove the scenario drawer and the phone-only hand code.

## Status

| Step | Desktop e2e | Phone e2e | Commit |
|---|---|---|---|
| 1 | 15/15 | 3/5 skill-test scenarios (the test screen jumped when a chip came or went) | `5d01041b3a` |
| 2 | 15/15 | 8/15: every skill-test scenario passes; the rest wait on steps 3–5 (below) | `adb2f73d01` |
| 3 | 15/15 | 10/15: hand cards play from the fan (own-echo, multi-draw) | `08021211b3` |
| 4 | 15/15 | 11/15: investigator row, one action row, threat strip; fight and investigate from the map; the log read through its toggle (reveal-before-question) | `7111202ada` |
| 5 | 15/15 | 15/15: the drawer, the phone investigator card, the in-play row and isMobile.ts are gone | `c565d423be` |
| + | 15/15 | 15/15 on `f0590c575f` (HUD tiles open the card view): `run.mjs all --device both`, 30/30 | `f0590c575f` |
| merge | 15/15 | 15/15 after merging `frontend-ux-redesign` (`788cff1b4d`, the soundtrack player as a map cell), music on. The map player is left out on a compact layout (`useCompactLayout`, in place of the removed `isMobile`) | merge |
| mockup | 15/15 | 15/15: the phone's foot and top follow the mockup's board (investigator row with portrait sheet, resource/draw piles, seat portraits, threat strip of log chips; one-row game bar with no site bar, slim agenda/act strip) | `478e327984` + top |
| fold | 15/15 desktop, 14/15 phone and fold | after merging `frontend-ux-redesign` `449fc6ea28`: map-follows-playback step 1 (the map does not pan to Roland) fails on every device, upstream too (same failure on the main checkout at that commit). e2e now has a fold device (700px) and `--jobs n`: `--device all --jobs 4` runs the 45 in ~7 min (`--jobs 6` let reveal-before-question read card names before the localized ones loaded) | merge + harness |

Steps 1–4 were committed with phone scenarios still failing; each failure is listed below with the step that owned it, and every one passes from step 5 on.

Phone failures left after step 2, and the step that owns each:
- ~~hand cards cannot be tapped (multi-draw, own-echo)~~ → fixed in step 3
- ~~reveal-before-question: the log tail~~ → step 4: the e2e reads it the way a player would (logTail opens the log panel and closes it)
- ~~playback, gathering-regression: a threat card drawn twice~~ → step 5 removed the phone investigator card and in-play row
- ~~act-advance, spawn-on-map: no top bar~~ → step 5 draws ScenarioTopBar on the phone; the spawn list is a narrow column so the map stays tappable

## isMobile after step 5

Gone: `src/arkham/isMobile.ts` is deleted, and ESLint still refuses the import path. What remains is input,
in the places a finger and a mouse act differently: `useFinePointer` in CardOverlay (the overlay takes
the whole window on touch), HandCard and SkillTestFocusModal (a tap opens the card view), Treachery
(an in-hand treachery's ability menu). Width in JS is `useCompactLayout` in Game.vue (the log starts
closed on a phone), Player.vue (the hand swipe) and Location.vue (a tooltip's side).
- "act 2 is up" never seen (act-advance, spawn-on-map): the top bar is not drawn on the phone → step 5
- the threat-area ring (playback) → step 4
- the log tail after a reload (gathering-regression) → step 5

## Backend changes this would need

None. Everything here is drawn from state and questions the backend already sends:
- the card view's buttons are the seat's existing choices on that card (`choicesForEntity`);
- draw, resource and end turn are the action choices the dock already used;
- investigate, move, fight and evade on the map are the choices a location or enemy already opens;
- the skill test screen uses the data it had (`skillMods`, `commitSlots`, `pumps`, `tokenEffects`, `waitingSeats`).

Nothing was found that the screen would have to compute or guess. The investigate and fight previews
were the only server additions, and they predate this work.

## Where the card view is used

On touch, a tap opens the card view (CardSheet) for: hand cards (paging through the hand),
commit cards and in-play modifiers in the skill test, the skill test's target card, and every
HUD tile (threat area, assets, in-play cards). Its buttons are `choicesForEntity`.

## Not done (front end), and why

- The desktop hover overlay does not list `choicesForEntity`: it takes no pointer events and
  closes as the pointer leaves the card, so it cannot hold buttons; on a mouse the card itself
  answers on click, as before.
- A tap on a map location or enemy opens its action list (ActionPickerModal), not the card view:
  that list carries the server's investigate and fight previews, which the card view does not.
- The threat strip shows the HUD's threat tiles in one scrolling line, not the log's card chips.
- Draw / resource / end turn are the docked action row, not chips inside the investigator row.
