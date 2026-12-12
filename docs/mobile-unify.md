# One game screen for phone and desktop

The phone and the desktop draw the same component tree. What differs by screen size
is layout, in CSS; what differs by input is how a card is reached (hover or tap).
Design mockups: the "Skill test mobile UI mockup" canvas.

## Two questions, one place each

| Question | Decides | Where |
|---|---|---|
| How wide is the screen? | where things go | `--layout-compact-max: 800px` in `styles/tokens.css`; CSS writes `@media (max-width: 800px)`; JS: `useCompactLayout()` (`composables/useLayout.ts`) |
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
| 4 | 15/15 | 11/15: investigator row, one action row, threat strip; fight and investigate from the map; the log read through its toggle (reveal-before-question) | step 4 |

Phone failures left after step 2, and the step that owns each:
- ~~hand cards cannot be tapped (multi-draw, own-echo)~~ → fixed in step 3
- ~~reveal-before-question: the log tail~~ → step 4: the e2e reads it the way a player would (logTail opens the log panel and closes it)
- playback, gathering-regression: a threat card is drawn twice on a phone (the new row and the old phone investigator card), a duplicate view-transition name → step 5
- "act 2 is up" never seen (act-advance, spawn-on-map): the top bar is not drawn on the phone → step 5
- the threat-area ring (playback) → step 4
- the log tail after a reload (gathering-regression) → step 5

## Backend changes this would need

None so far. (Investigate and fight previews already come from the server; everything else is drawn from existing state and questions.)
