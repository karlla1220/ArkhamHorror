# Scenario drawer + top-bar right side: re-homing checklist

What has to survive when the `.scenario-cards` drawer in `Scenario.vue` (template lines 2817-3350,
plus its script) and the right side / agenda-act tiles of `ScenarioTopBar.vue` are deleted.

Paths are relative to `frontend/src/arkham/components/` unless they start with `frontend/` or `src/`.
"Kept by" names a surviving component that already does the thing; "NOT kept" means nothing else does.
Tags: [debug] debug-only, [choice] answers a question, [view] display only, [playback], [harness].

Components rendered only inside the drawer (lose their last mount point): `Agenda.vue`, `Act.vue`,
`StackIndicator.vue` (via Agenda/Act), `VictoryDisplay.vue` (+ `debug/VictoryCardMenu.vue` mounted from it),
`TheDrownedCity/CthulhuBoard.vue`. `ScenarioDeck.vue` keeps its desktop mount (`Scenario.vue:3392`, map tray).

## Stages (branch `ux/scenario-bar`)

1. **Dock takes the encounter piles and the victory display; the top bar's right side goes.** Done in the
   first commit. The drawer keeps its encounter-deck and victory sections for mobile only.
2. **Done.** Slim agenda/act banners (잠식 doom, name top-left, seals bottom-left, track bottom-right), replacing
   the top-bar pills. Keep `data-anchor-id`, the highlight/playback classes (update `harness/e2e/scenarios/playback.mjs`),
   action badges, `pick()`, modifier pip, `data-image-id`/`data-sideways`.
3. **Done.** Attached / next-to / under cards hang below the banner and the bar grows by them; enemies next to the
   agenda/act stand beside the banner as full `Enemy.vue` (scene view). Grouping in `agendaActHangers.ts`,
   strips + popovers of the real components in `BannerHangers.vue` (3 strips, then "+N").
4. **Done.** Off-map entities (global, pursuit, void, In the Shadows …) in the bar's right side; the scenario
   reference panel (counters, abilities, keys, sealed tokens, difficulty select, Debug button) opens from the
   scenario chip; the rule reminders with the rain and Blob switches sit on the bar's right; the desktop
   drawer is gone. **Mobile keeps the drawer** until mobile is redesigned (Other: "Mobile has no top bar").
   How: Scenario.vue keeps every block where its state lives and teleports it (`#scenario-reference-slot`,
   `#scenario-offmap-slot` in ScenarioTopBar) on desktop; on mobile the teleports are off. The bar emits
   `slotsReady` on mount and the teleports are re-keyed on every target change (never toggled in place:
   that threw `insertBefore` on a mobile→desktop resize).

Known gaps left by stage 1: the dock's EncounterDeck has no keyboard activation. (Victory-zone enemies:
fixed in stage 4.)

Known gaps left by stage 3: a hidden pile (Blood on the Altar) shows a disabled strip, as the old disabled
button did.

Left on purpose after stage 4 (unchecked below): the agenda/act flip animation, portrait-back detection and
the deck-advance leave transition (Agenda.vue / Act.vue visuals; the advance spotlight covers the moment);
`decksLayout` grid placement of several decks (the bar lists them in a row); dead `.scenario-cards` CSS in
the upstream-shared Campaign.vue / StandaloneScenario.vue; mobile.

After review (stage 4 fixes): if the top bar goes away on desktop (its error boundary), it emits
`slotsGone` and the drawer comes back with the agenda, act, reference and off-map blocks; Retry puts
them back in the bar. Agenda.vue / Act.vue read their lists from `agendaHangers` / `actHangers`
(deck piles and next-to entities on the first agenda/act only, as on the banner). The mobile drawer's
encounter piles are DockDiscardSlot + EncounterDeck. StackIndicator takes only `groups`. The Blob
lights switch follows its anchor with a ResizeObserver on the off-map slot. The reference panel
closes by itself after a question it opened for. Choice rules shared in `useActionHub.ts`
(`choiceIsAbout`, `onlyChoicesAbout`, `isInertMessage`), tested in `tests/choiceAbout.test.mjs`.

Known gaps left by stage 4: the reference chip's ring and auto-open were checked in the smoke test only,
not live (no scenario at hand offered a scenario ability, key or sealed token). Off-map cards draw at the
bar's `--card-width` (52px); hover shows them whole. Mobile is unchecked beyond "the drawer still shows".

## Debug

- [x] [debug] Drawer is forced open in debug: `debug.active` makes every section (encounter decks, agenda/act, scenario guide, victory) render — `Scenario.vue:2565-2575, 2597`. New homes must not hide debug-only bits behind "only when relevant". NOT kept. **Done:** replaced: the debug-only bits (difficulty select, Debug button) are always mounted in the reference panel; the chip opens it. Agenda doom ± is on the banner in debug.
- [x] [debug] Encounter discard "Shuffle back in" button (`ShuffleEncounterDiscardBackIn`) — `Scenario.vue:2960-2962`. NOT kept (BottomDeckDock discard slot is a plain button, `BottomDeckDock.vue:176-197`). **Done:** → `DockDiscardSlot.vue` (debug button under the slot).
- [x] [debug] Spectral discard "Shuffle back in" (`ShuffleEncounterDiscardBackInByKey` `SpectralEncounterDeck`) — `Scenario.vue:3009-3011`. NOT kept. **Done:** → `DockDiscardSlot.vue` with `deckKey`.
- [x] [debug] Encounter deck debug window: draw N (stepper 1-20), select-and-draw, shuffle, discard 1 / shift-click 5, "card to deck" — `EncounterDeck.vue:278-309`. Kept by EncounterDeck in `BottomDeckDock.vue:169-174` (regular deck only; hidden for c10651). **Done.**
- [x] [debug] Encounter deck "add card" modal (search encounter cards, `CreateCard` + `DebugAddToEncounterDeck`, outside-scenario-set warning, Esc closes) — `EncounterDeck.vue:169-272, 311-351`. Kept via BottomDeckDock (regular deck only). **Done.**
- [x] [debug] Spectral encounter deck debug window + add-card modal (same component, `spectral` prop, deck key `SpectralEncounterDeck`) — `Scenario.vue:3015-3022`. NOT kept (BottomDeckDock never passes `spectral`). **Done:** → dock's spectral pair passes `spectral`.
- [x] [debug] Agenda doom −1 / +1 (shift-click +5) buttons (`TokenMessage` `RemoveTokens_`/`PlaceTokens_` on `AgendaTarget`) — `Agenda.vue:389-405`. NOT kept. **Done:** − / + beside the banner's doom seal in debug (`sendAgendaDoom`, shift-click +5).
- [x] [debug] Cards under the agenda viewable in debug even in Blood on the Altar (c02195 hides them otherwise) — `Agenda.vue:46-52, 465-466`. NOT kept. **Done:** the strip's group is `hidden` unless `debug.active` (`agendaActHangers.ts`); with debug the popover shows the cards.
- [x] [debug] Face-down cards under the act turned face-up in debug — `Act.vue:157-162`. NOT kept. **Done:** `revealFacedownCard` (moved to `agendaActHangers.ts`) maps the popover's cards in debug.
- [x] [debug] Scenario difficulty select (`SetScenarioDifficulty`; reference card image switches immediately via `pendingScenarioDifficulty`) — `Scenario.vue:3226-3234, 1221-1247`. NOT kept (only entry point). **Done:** in the reference panel (teleported block, unchanged).
- [x] [debug] "Debug" button opening the ScenarioDebug modal (count editors, custom token bags, Blob, Doom of Arkham Pt II draw) — `Scenario.vue:3235-3242`, modal `Scenario.vue:3659-3666`, gate `src/arkham/debug.ts:37-41`. NOT kept (only entry point; the modal itself stays mounted in Scenario.vue). **Done:** in the reference panel (teleported block, unchanged).
- [x] [debug] Victory display per-card debug menu (remove from game / set aside / discard via `debugMoveCard`) on the top card and on each card in the popover — `VictoryDisplay.vue:65, 86-90`, `debug/VictoryCardMenu.vue:24-33`. NOT kept (BottomDeckDock victory pill opens CardRow, which has no such menu). **Done:** → dock victory popover (`CardsUnderIndicator` + `VictoryCardMenu` overlay).
- [x] [debug] Debug windows / buttons of entities drawn only in the drawer (Enemy, Treachery "Discard" + debug window, Story, Asset, Location `debug-open`) — e.g. `Treachery.vue:234-240`, `Story.vue:150-160`. Kept only if the new home mounts the same components (`Enemy.vue`, not bare `SceneEnemyFace.vue`). **Stage 3:** agenda/act ones kept — the strips' popovers mount the real Treachery/Story/Asset/Event/Key components and the beside enemies are `Enemy.vue`. Global/off-map ones wait for stage 4. **Done:** agenda/act ones in the strips' popovers and beside enemies (stage 3); off-map ones are the same components teleported to the bar.
- [x] [debug] Mobile ScenarioDeck "show cards" button — `ScenarioDeck.vue:187` (mobile copy `Scenario.vue:2909-2920`). Desktop copy kept at `Scenario.vue:3392`. **Done:** kept: the mobile drawer stays.

## Choices/highlights

- [x] [choice] Agenda card click answers `TargetLabel` on the agenda (`agenda--can-progress` select ring) — `Agenda.vue:80-84, 374-377`. Kept by top-bar pill single-choice click (`ScenarioTopBar.vue:149, 295-307`) until the pill goes. **Done:** kept by the banner (`pick`, single-choice click, `stb-card-pill--actionable`).
- [x] [choice] Agenda abilities (`AgendaSource` or `ProxySource` → agenda) as sideways AbilityButtons — `Agenda.vue:86-115, 420-428`. Kept by top-bar action buttons (`ScenarioTopBar.vue:355-369`) until they go. **Done:** kept by the banner's action badges.
- [x] [choice] Act card click: `TargetLabel` on the act, else toggles an AbilitiesMenu below the card — `Act.vue:283-298, 483-497, 539-546`. Kept by top-bar act buttons (`ScenarioTopBar.vue:436-450`) until they go. **Done:** kept by the banner's click and action badges.
- [x] [choice] Act objective ring (`act--objective`, `objective-ring`) when an `Objective` ability is offered — `Act.vue:103-107, 467-473`. Top bar: `advance` badge + `stb-card-pill--advance` (`ScenarioTopBar.vue:110-111, 216, 382`). **Done:** kept: `advance` badge + `stb-card-pill--advance` on the banner.
- [x] [choice] Act "objective blocked" lock badge (CannotTriggerFastAbilities in a player window; tooltip, `data-image-id` of the blocking card) — `Act.vue:113-136, 475-482`. NOT kept. **Done:** a lock badge on the act banner (`stb-objective-blocked`, tooltip, `data-image-id` of the blocking card); the rule is shared with Act.vue in `actObjectiveBlock.ts`.
- [x] [choice] Top-bar action badge kinds (advance/target/action/forced/fast/reaction) with icon and HTML ability tooltip — `ScenarioTopBar.vue:89-122, 355-369, 436-450`. Must move to the new banner. **Done (stage 2):** → kept in the banner's foot.
- [x] [choice] Top-bar `pick()` routes an ActionAbility through `actionHub.confirmAction` (opens ActionPickerModal anchored on `data-anchor-id`) — `ScenarioTopBar.vue:49-57`, `src/arkham/composables/useActionHub.ts:126-137`. Must move. **Done (stage 2):** → unchanged in the banner.
- [x] [choice] Pill is a button only with exactly one choice (`primaryChoiceIndex`; `role=button`, `tabindex=0`, Enter key) — `ScenarioTopBar.vue:149, 187, 295-306, 375-391`. Must move. **Done (stage 2):** → unchanged in the banner.
- [x] [choice] Drawer auto-opens when an agenda or act has more than one choice (`hasMultiChoiceAgendaOrAct`) — `Scenario.vue:2483-2487, 2535`. NOT kept. **Done:** replaced: the banner lists each choice as an action badge; nothing to open.
- [x] [choice] Encounter-discard choice (`TargetLabel` on a `CardIdTarget` in the discard, or an `EnemyTarget` whose card is there) auto-opens the drawer, rings the discard popover (`highlighted`) and forces it open, and closes any CardRow — `Scenario.vue:1869-1879, 2016-2026, 2511-2512, 2949, 2956`. NOT kept (BottomDeckDock slot has no highlight and no auto-open). **Done:** → dock slot rings `bdd-slot--can-interact`; desktop opens the discard card row (Scenario.vue watcher). Not yet seen live with a real question.
- [x] [choice] Victory-display choice (`TargetLabel` / `CardPile` naming a victory card) shows VictoryDisplay with its popover ringed — `Scenario.vue:2470-2482, 2574, 2594, 2921`, `CardsUnderIndicator.vue:105-106`. NOT kept (BottomDeckDock victory pill has no highlight). **Done:** → victory popover `highlighted` + `autoShowWhenOnlyChoice`.
- [x] [choice] Enemies in the victory display zone (`OutOfPlay VictoryDisplayZone`) drawn as full Enemy (choosable) — `VictoryDisplay.vue:40-42, 67-73`. NOT kept. **Done:** on desktop a "승리 점수" group on the bar's right side draws them as scene enemies (an `EnemyTarget` question rings them); their cards stay in the dock's victory pill. Mobile keeps VictoryDisplay.vue.
- [x] [choice] Hollowed-card choice opens the hollowed popover — `Scenario.vue:2008-2028, 3265-3274`. NOT kept. **Done:** kept: the same pile and watcher, teleported to the bar's right side.
- [x] [choice] Encounter deck choice (`EncounterDeckTarget`): top-bar `stb-util-btn--actionable` with keyboard (`ScenarioTopBar.vue:230-232, 474-486`); EncounterDeck `can-interact` + chooser portrait (`EncounterDeck.vue:69-81, 356-373`). Kept by BottomDeckDock's EncounterDeck (no keyboard). **Done:** → dock EncounterDeck (still no keyboard).
- [x] [choice] Spectral deck choice (`ScenarioDeckTarget` when the seat has `UseEncounterDeck SpectralEncounterDeck`) — `EncounterDeck.vue:46-49, 69-75`, mount `Scenario.vue:3015-3022`. NOT kept. **Done:** → dock spectral EncounterDeck.
- [x] [choice] Scenario abilities (`ScenarioSource`, Ultimatum/Boon except Boon of the Child) as AbilityButtons on the reference card; also auto-open the drawer — `Scenario.vue:1288-1314, 2545, 3129-3135`. NOT kept here (ActionCommandDock `cardAbility` may cover action abilities only, `ActionCommandDock.vue:265-290`). **Done:** AbilityButtons in the reference panel; the chip rings (`referenceHasChoice`) and the panel opens by itself when every choice left is there (`referenceAutoOpen`).
- [x] [choice] Set-aside keys and spent keys (KeyToken, `key--can-interact`) — `Scenario.vue:3144-3146, 3223-3225`, `Key.vue:58-80`. NOT kept. **Done:** in the reference panel; a `KeyLabel` for one rings the chip (`choicePicksKey`).
- [x] [choice] Keys on the act (KeyToken) — `Act.vue:508-515`. NOT kept (top bar shows only a count, `ScenarioTopBar.vue:425-427`). **Done:** a "열쇠 N" strip; its popover mounts `Key.vue` (`key--can-interact`); the strip rings on a matching `KeyLabel`.
- [x] [choice] Chaos tokens sealed on the scenario reference (SealedChaosTokens, choosable) — `Scenario.vue:1797-1798, 3180-3186`. NOT kept. **Done:** in the reference panel; a choice naming one rings the chip (hub `highlightIds`).
- [x] [choice] Treacheries next to the scenario reference (`NextToScenarioReference`, Primordial Evils) — `Scenario.vue:1808-1812, 3187-3197`. NOT kept. **Done:** in the reference panel; ring as above.
- [x] [choice] Cards under the scenario reference (CardsUnderIndicator, choosable) — `Scenario.vue:1792-1796, 3243-3252`. NOT kept. **Done:** in the reference panel; ring as above.
- [x] [choice] Treacheries next to the agenda, in placement order (`meta.nextToAgendaOrder`, then unrecorded ones) — `Agenda.vue:226-268, 354-361`. NOT kept. **Done:** `agendaHangers` orders by `meta.nextToAgendaOrder`, then unrecorded ones; consecutive copies share a strip (×N).
- [x] [choice] Treacheries next to the agenda when no agenda is in play (grouped by card code, stacked) — `Scenario.vue:1803-1806, 3046-3058`. NOT kept. **Done:** a "사건 옆" group on the bar's right side (desktop); the mobile drawer keeps its stack.
- [x] [choice] Events / stories / enemies next to the agenda (`NextToAgenda`) — `Agenda.vue:230-244, 331-353`. NOT kept. **Done:** events and stories hang as strips; enemies stand beside the banner (`besideEnemies`, `Enemy.vue` with `atLocation`).
- [x] [choice] Enemies attached to the agenda (`AttachedToAgenda` this agenda) — `Agenda.vue:239-241, 429-435`. NOT kept. **Done:** beside the banner as scene enemies.
- [x] [choice] Treacheries attached to the agenda, grouped by code, slide out when the pointer is on the art (not its buttons), stay out until it leaves the group — `Agenda.vue:270-287, 436-463`. NOT kept (top bar shows a count, `ScenarioTopBar.vue:347-349`). **Done:** replaced: an "부착" strip per run of the same card; click opens the real `Treachery.vue` cards (no slide-out).
- [x] [choice] Treacheries next to the act (`NextToAct`) — `Act.vue:353-357, 528-537`. NOT kept. **Done:** "옆" strips under the first act.
- [x] [choice] Treacheries attached to the act (`act.treacheries`) — `Act.vue:558-565`. NOT kept (count only, `ScenarioTopBar.vue:428-430`). **Done:** "부착" strips.
- [x] [choice] Enemies next to the act (Hound of Tindalos; their only drawing) — `Act.vue:359-366, 566-573`. NOT kept. **Done:** beside the act banner as scene enemies.
- [x] [choice] Assets next to the act (Starfall's story assets; only drawing) — `Act.vue:377-385, 574-581`. NOT kept. **Done:** "옆" strip per asset; popover mounts `Asset.vue`.
- [x] [choice] Stories next to the act: under 3 inline; 3+ collapse to one card + click Dropdown of all; auto-opens on a Forced story ability; choosing closes it — `Act.vue:368-448, 582-641`. NOT kept. **Done:** all stories next to the act share one strip whose popover lists them; it opens by itself when every actionable choice is on them (`onlyChoicesIn`, via the action hub); choosing closes it.
- [x] [choice] Cards under the act (deck pile + `act.cardsUnderneath`) as CardsUnderIndicator, choosable — `Act.vue:153-162, 547-554`. NOT kept (count only, `ScenarioTopBar.vue:192-195`). **Done:** an "아래" strip (first act also takes the deck pile); popover of `Card.vue`, ringed on a `CardIdTarget` through the hub's `highlightIds`.
- [x] [choice] Global enemies (`OtherPlacement Global`, not as-self-location) — `Scenario.vue:1578-1605, 3087-3094`. NOT kept. **Done:** a "전역" group on the bar's right side, as scene enemies.
- [x] [choice] Global stories (stable key so a flip animates instead of remounting) — `Scenario.vue:1771-1787, 3096-3103`. NOT kept. **Done:** in the "전역" group, same key.
- [x] [choice] Global assets (`OtherPlacement Global`) — `Scenario.vue:1789-1791, 3105-3112`. NOT kept. **Done:** in the "전역" group.

## Drag and drop

- [x] [debug] Encounter discard is a debug card-move drop target (`CardTarget` → `DebugCardDiscard`; refuses seal drags and in-play drags; `discard--drop-target` / `discard--drop-refused` outline) — `Scenario.vue:1715-1761, 2923-2933`. NOT kept. **Done:** → `useEncounterDiscardDrop` in `encounterPiles.ts`, used by the dock slot and the mobile drawer.
- [x] [debug] Empty encounter discard still a drop target (`encounter-discard-placeholder`) — `Scenario.vue:2965-2978`. NOT kept. **Done:** → dock slot stays enabled in debug when empty.
- [x] [debug] Encounter deck drop: card → shuffle in (`DebugDeckShuffle`), dragged enemy → `ShuffleIntoDeck`; refused outline for wrong backs and chaos-token drags — `EncounterDeck.vue:92-140, 356-363`. Kept by BottomDeckDock's EncounterDeck (regular deck only). **Done:** kept by the dock's EncounterDeck.
- [x] [debug] Spectral deck drop (same, `SpectralEncounterDeck`) — `Scenario.vue:3015-3022`. NOT kept. **Done.**
- [x] [debug] Scenario reference card takes debug token / seal drops (`cardDropHandlers(scenarioTarget)`; e.g. resources on the reference, Traces to Nowhere seals) — `Scenario.vue:1927-1929, 3117`, `src/arkham/debugCardDrop.ts:30-49`. NOT kept (top-bar reference chip has no handlers). **Done:** the chip carries the same drop handlers (`referenceDrop`), and the reference image in the panel keeps them.
- [x] [debug] Dragging cards out of the encounter-discard popover (popover hides during the drag, returns after) — `Scenario.vue:2947-2959`, `CardsUnderIndicator.vue:148-162`. Partly kept: CardRow from BottomDeckDock drags too (`CardRow.vue:61-72, 84`). **Done:** kept: CardRow from the dock drags.
- [x] [debug] Dragging cards out of the victory display (`draggableCards`, `startCardDrag` → `CardTarget`) — `VictoryDisplay.vue:52-59, 84-87`. Partly kept via CardRow (opened by the victory pill). **Done:** → victory popover `draggableCards`.
- [x] [debug] Entities drawn only in the drawer are drag sources (Enemy `draggable` + `startDrag`, Key `dragstart`, Treachery tuck) — `Enemy.vue:545-546`, `Key.vue:80`, `Treachery.vue:189-190`. Kept only if the same components are mounted. **Stage 3:** kept for agenda/act cards inside the strips' popovers and the beside enemies. **Done:** same components mounted in the strips' popovers, beside the banners and on the bar's right side.
- [x] [view] The floating drop hint (`DebugCardDropHint`) is mounted once in Scenario.vue outside the drawer — `Scenario.vue:2667`. Kept. **Done:** kept.

## Display

- [x] [view] Agenda doom meter: shows max(agenda doom, total doom) / threshold with fill %, raised/lowered threshold colouring, open meter when no threshold — `ScenarioTopBar.vue:124-139, 327-343`. Must move to the new banner. **Done (stage 2):** → doom seal bottom-left (`stb-doom-meter`, raised/lowered/open) plus 잠식 (`--stb-rot`, `stb-card-pill--doom-near`).
- [x] [view] Agenda doom pool on the card (hidden on a flipped agenda unless it still has doom), eclipse and ward tokens — `Agenda.vue:300-301, 388-399`. NOT kept. **Done:** the banner's doom seal; eclipse/ward and other tokens as localized badges beside it.
- [x] [view] Agenda extra token badges (any non-doom token) — `ScenarioTopBar.vue:145-147, 344-346`. Must move. **Done (stage 2):** → banner foot.
- [x] [view] Act clue / resource / breach pools — `Act.vue:311-317, 501-507`; top-bar badges `ScenarioTopBar.vue:188-189, 209, 415-424`. Must move. **Done (stage 2):** → banner foot (clue seal, resource/breach badges).
- [x] [view] Treachery / under / keys / breaches count badges on the pills — `ScenarioTopBar.vue:347-352, 422-433`. Must move or be replaced by the hanging cards. **Done:** treachery/under/keys counts replaced by the strips; the breaches badge stays on the act banner.
- [x] [view] Agenda/act title (localized via `lookupCardName`), step label, aria-label "Agenda N — name" — `ScenarioTopBar.vue:150-157, 196-203`. Must move. **Done (stage 2):** → name from the top-left, step after the short kind label (`agendaShort`/`actShort`).
- [x] [view] Thumbnail crop: agenda front crops left, act front crops right, backs full — `ScenarioTopBar.vue:160, 206, 308-317, 393-402`. Must move (smoke-tested). **Done (stage 2):** → `stb-card-pill__thumb--left/--right/--full` as background crops.
- [x] [view] Modifier pip + `data-modifiers` / `data-stats` (threshold reading) for the magnifier — `Agenda.vue:303-315, 381-384`, `Act.vue:450-458, 495-498`, `ScenarioTopBar.vue:173-175, 219-220, 302-304, 318-322`. Must move. **Done (stage 2):** → pip top-right of the banner; attributes unchanged.
- [x] [view] `data-image-id` + `data-sideways="true"` on pills so CardOverlay magnifies the card sideways — `ScenarioTopBar.vue:301-302, 387-388`, `CardOverlay.vue:233`. Must move. **Done (stage 2).**
- [x] [view] Flipped agenda back errata (Doom of Arkham Pt II c11691b `data-errata`) — `Agenda.vue:59-73, 380`. NOT kept. **Done:** `data-errata` on the agenda banner; the map is shared with Agenda.vue in `agendaBackErrata.ts`.
- [ ] [view] Flip animation on agenda/act image change (`useCardFlip`, `card--flipping`, diagonal) — `Agenda.vue:57, 375`, `Act.vue:61, 488-489`. NOT kept.
- [ ] [view] Portrait backs detected from the loaded image (act/agenda flipping to an enemy/location) — `Agenda.vue:289-298`, `Act.vue:300-309`. NOT kept.
- [ ] [view] Deck-advance leave transition (420 ms) when an agenda/act is replaced — `Scenario.vue:3026-3030, 3060`. NOT kept.
- [x] [view] Stack indicator pips + popover of completed / current / remaining cards, grouped by stage, completed cards showing their resolved side — `Agenda.vue:120-224, 363-371`, `Act.vue:164-281, 518-526`, `StackIndicator.vue`. NOT kept (top bar has only counts it never renders: `remaining`/`completed` at `ScenarioTopBar.vue:140-141, 190-191`). **Done:** the banner's progress track is the trigger of StackIndicator's popover (new `trigger` slot); the grouping is shared with Agenda.vue / Act.vue in `agendaActStack.ts`.
- [ ] [view] Multiple agenda / act decks laid out by `scenario.decksLayout` grid areas `agenda<deckId>` / `act<deckId>` — `Scenario.vue:1551-1558, 3025, 3041, 3071`. Top bar lists every agenda/act but without the layout.
- [x] [view] Cards next to the agenda deck / act deck shown as images (`cardsNextToAgendaDeck`, `cardsNextToActDeck`; portrait cards keep their aspect) — `Agenda.vue:325-330, 489-497`, `Act.vue:555-557`. NOT kept. **Done:** a "옆" strip whose popover shows the cards (`Card.vue`).
- [x] [view] Cards under the agenda deck: "N cards underneath" button opening CardRow (`show` emit) — `Agenda.vue:117-118, 465-466`, `Scenario.vue:3043`. NOT kept. **Done:** an "아래" strip with the count; popover shows the cards.
- [x] [view] Scenario reference card image (difficulty side; Written in Rock 10501/10502 special case) plus `additionalReferences` — `Scenario.vue:1227-1250, 3118-3128`. Top-bar chip shows the reference thumbnail only (`ScenarioTopBar.vue:247-260`). **Done:** in the reference panel (teleported block).
- [x] [view] Reference card `data-spent-keys` / `data-depth` attributes — `Scenario.vue:3121-3122`. NOT kept. **Done:** kept on the panel's reference image.
- [x] [view] Scenario resource/damage pool on the reference card (`hasPool`) — `Scenario.vue:1881-1884, 3175-3178`. NOT kept. **Done:** in the reference panel.
- [x] [view] Encounter discard top card + count + popover of all discards — `Scenario.vue:2923-2959`. Kept by BottomDeckDock slot (top image with mutated suffix, count, opens CardRow; no popover). **Done:** kept by the dock slot.
- [x] [view] Encounter deck size, top card shown face-up while `TopCardOfEncounterDeckIsRevealed` (deck dimmed), and that modifier auto-opens the drawer — `EncounterDeck.vue:51-67, 366`, `Scenario.vue:2499-2510`. Kept by BottomDeckDock's EncounterDeck (auto-open moot). **Done:** kept by the dock's EncounterDeck.
- [x] [view] Top-bar encounter deck / discard / victory count buttons (discard disabled at 0, victory only when > 0) — `ScenarioTopBar.vue:225-228, 474-506`. Kept by BottomDeckDock (`BottomDeckDock.vue:104-113, 166-197`). **Done:** → removed from the top bar.
- [x] [view] Victory display top card (Unfinished Business shown flipped) and full popover — `VictoryDisplay.vue:23-47, 62-91`. Partly kept: the victory pill opens CardRow (no flip fix-up, no enemies). **Done:** → popover shows the flipped cards; enemies in the victory zone are still not drawn as Enemy (see Enemies in the victory display zone).
- [x] [view] Chaos symbol chips (hover = effect tooltip, click = chaos bag) — `ScenarioTopBar.vue:234-240, 456-472`. Kept by `BottomDeckDock.vue:39-47, 115-136`, but the filters differ: top bar keeps `count > 0 || effectHtml`, the dock `count > 0 || liveEffects.length > 0`. **Done:** → removed from the top bar; the dock's filter (`count > 0 || liveEffects`) is kept: a symbol not in the bag with only reference text no longer shows.
- [x] [view] Chaos bag opener — top bar via chips (`emit('openChaosBag')`); kept by BottomDeckDock medallion (`BottomDeckDock.vue:138-152`) and the menu entry `viewChaosBag`. **Done.**
- [x] [view] "Show / hide cards" collapse toggle (disabled while auto-open) — `ScenarioTopBar.vue:508-519`, state `Scenario.vue:2469`. Goes away with the drawer. **Done:** gone with the desktop drawer; locale keys removed.

## Playback

- [x] [playback] Agenda/act pill rings: `stb-card-pill--highlighted` (hovered choice, not while threat), `stb-card-pill--playing-threat` (a played log row naming it), `playback-anchor` (where the 재생 모달 sits) — `ScenarioTopBar.vue:52, 300, 380-386`. Must move to the new banner (harness asserts on them). **Done (stage 2):** → same classes on the banner.
- [x] [playback] Agenda.vue and Act.vue carry no ring at all; only the top-bar pills do. The new banner is the only agenda/act ring once the pills go. **Done:** the banner rings (highlight / playing-threat / playback-anchor); strips ring for what hangs off it.
- [x] [playback] Entities drawn in the drawer ring themselves (`enemy--playing-threat`, `treachery--playing-threat`, `playback-anchor` in Enemy/Treachery/Asset) — `Enemy.vue:500, 536, 556`, `Treachery.vue:188`, `Asset.vue:513`. Kept only if those components are mounted in the new home. **Stage 3:** strips take `banner-hanger--highlighted` / `--playing-threat` / `playback-anchor` from the board highlight (entity and card ids); the popover's components ring as before. Off-map ones wait for stage 4. **Done:** the same components ring wherever they are now mounted; strips ring for theirs.
- [x] [playback] `.playback-anchor` outside the map gets the CSS anchor name only when the map has none — `src/styles/components.css:535-540`. The banner copy must be the one visible copy. **Done:** with the desktop drawer gone there is one copy of each agenda/act card (the banner); the popover copy exists only while open.
- [x] [view] Encounter discard is a card-flight pile: `data-card-flight-pile` with every id in the pile + view-transition style, so a dismissed 공개 card flies home to it — `Scenario.vue:1686-1694, 2934-2938`, `src/arkham/views/Game.vue:650-670`. NOT kept (BottomDeckDock slot lacks the attribute; not log playback, a reveal-close animation). **Done:** → `DockDiscardSlot.vue` carries `data-card-flight-pile`; the drawer copy is mobile-only now.

## Harness selectors

- [x] [harness] `.stb-card-pill--playing-threat`, `.stb-card-pill--highlighted` in RINGS/MARKS and the "doom on agenda rings the agenda" step — `frontend/harness/e2e/scenarios/playback.mjs:39-47, 392-395`. Rename there when the banner replaces the pill. **Done:** class names kept on the banner; nothing to rename.
- [x] [harness] `.playback-anchor` (CSS anchor-name lookup) — `frontend/harness/e2e/scenarios/playback.mjs:67`, `map-follows-playback.mjs:10`. **Done:** kept on the banner and the strips.
- [x] [harness] `.scenario-top-region` text snapshot and the player-area filter — `frontend/harness/e2e/table.mjs:96-98`. Keep the class or update both lines. **Done:** class kept; the snapshot now also reads the off-map groups and strips.
- [x] [harness] `[class*="can-interact"]` "offered" list (catches `act--can-interact`, `key--can-interact`, `enemy--can-interact`, `can-interact` on decks/tarot; not `agenda--can-progress`) — `frontend/harness/e2e/table.mjs:87`, `run.mjs:169-172`, `checks/dom.mjs:43`. Banner clickables should keep a `--can-interact` class. **Done:** strips use `banner-hanger--can-interact`, the chip `stb-scenario-chip--can-interact`.
- [x] [harness] Smoke test mounts ScenarioTopBar with `shelfOpen`/`shelfAutoOpen` props — `frontend/tests/hudComponentsSmoke.test.mjs:475-482`. **Done:** props dropped; the smoke test checks the slots, the chip ring and auto-open (`topBarProps`).
- [x] [harness] Smoke asserts `stb-action-btn--forced` + "강제 격발" — `frontend/tests/hudComponentsSmoke.test.mjs:1002-1027`. **Done:** still passes.
- [x] [harness] Smoke asserts `scenario-top-bar`, agenda/act names, "1 / 3", `stb-doom-icon`, `stb-card-pill__thumb--left/--right`, `stb-action-btn--action`, `action-icon`, "탐사", `data-image-id="01105"/"01108"`, `data-sideways="true"`, `stb-util-btn--actionable`, `stb-card-pill--actionable` — `frontend/tests/hudComponentsSmoke.test.mjs:1029-1077`. **Done (stage 2):** → passes against the banner (only the encounter-deck assertion moved, see stage 1).
- [x] [harness] Smoke asserts `stb-symbol-strip` and "×2" in the top bar — `frontend/tests/hudComponentsSmoke.test.mjs:1200-1223`. **Done:** → now asserts `bdd-symbol-strip`.
- [x] [harness] Smoke asserts BottomDeckDock: `bottom-deck-dock`, `bdd-chaos-medallion`, `bdd-symbol-strip`, `bdd-victory-pill`, `encounter-deck` + `can-interact`, `bdd-slot--empty` — `frontend/tests/hudComponentsSmoke.test.mjs:1652-1691`. Survives; extend if discard gains a ring/drop. **Done:** still passes.
- [x] [harness] `data-anchor-id` on agenda/act pills is the first lookup of `entityElements` (peer focus marks, ActionPickerModal anchor, skill-test cause) — `src/arkham/boardAnchor.ts:9-18`, `ScenarioTopBar.vue:299, 379`. New banner must carry it. **Done (stage 2):** → same attribute on the banner.

## Scenario-specific

- [x] [choice] In the Shadows (`meta.locationsInShadows` left/middle/right) locations, `InTheShadows` enemies and investigators (investigator portraits are passed `choices=[]`) — `Scenario.vue:1606-1618, 2822-2869`. NOT kept. **Done:** a "그림자 속" group on the bar's right side; enemies as scene enemies; investigators still `choices=[]` as before.
- [x] [choice] Tarot cards on mobile (TarotSource ability click, `can-interact`, facing class) — `Scenario.vue:2390-2398, 2870-2880`. Desktop copy kept in map tray `Scenario.vue:3381-3391`. **Done:** kept: the mobile drawer stays.
- [x] [choice] Scenario decks (exploration etc.) on mobile — `Scenario.vue:2909-2920`. Desktop copy kept at `Scenario.vue:3392-3401`. **Done:** kept: the mobile drawer stays.
- [x] [choice] First enemy in the Void / The Depths (`OutOfPlay VoidZone|TheDepths`) — `Scenario.vue:1593, 1620, 2881-2888`. NOT kept (also in the out-of-play window via menu). **Done:** a "공허" group on the bar's right side, scene enemy.
- [x] [choice] Pursuit enemies (`OutOfPlay PursuitZone`) — `Scenario.vue:1590-1604, 3078-3085`. NOT kept (also in the out-of-play window). **Done:** a "추격" group on the bar's right side, scene enemies.
- [x] [choice] Doom of Arkham Pt II Cthulhu Board: three facet slots, active facet `sourceHighlighted`, empty slots — `Scenario.vue:1915-1921, 2889-2908`, `TheDrownedCity/CthulhuBoard.vue:28-55`. NOT kept. **Done:** the board row teleported to the bar's right side, unchanged.
- [x] [view] Doom of Arkham Pt II resolving Cthulhu-deck story card beside the board (`source-highlight` while a facet is active) — `Scenario.vue:1896-1913, 2890-2901`. NOT kept. **Done:** same row, unchanged.
- [x] [view] Doom of Arkham Pt II: Cthulhu deck action stories that stay in play sit next to the agenda (Fifth Eye, Hope Fades) — `Agenda.vue:234-237`. NOT kept. **Done:** "옆" strips (story art), popover mounts `Story.vue`.
- [x] [choice] Spectral encounter deck + spectral discard (Haunted / Wages of Sin style), "Spectral" label — `Scenario.vue:1763-1769, 2988-3022`, `EncounterDeck.vue:27-31, 83-88, 367`. NOT kept. **Done:** stage 1: the dock's spectral pair (`bdd-encounter-piles--spectral`).
- [x] [choice] Hollowed cards pile (investigator `Hollow` modifiers) with popover — `Scenario.vue:1667-1670, 3255-3276`. NOT kept. **Done:** on the bar's right side, same pile and popover.
- [x] [choice] Blood on the Line: defeated investigator minis tucked under the agenda — `Agenda.vue:246-249, 408-419`. NOT kept. **Done:** an "아래" strip; popover mounts `Investigator.vue` portraits with the seat's choices.
- [x] [view] Blood on the Altar (c02195): cards under the agenda hidden (disabled button) — `Agenda.vue:46-52, 466`. NOT kept. **Done:** the strip is disabled (no popover) unless debug.
- [x] [view] Scenario counters on the reference card: depth (CurrentDepth), civilians slain, Strength of the Abyss, targets, scraps, switches, darkness level, Sign of the Gods, Cthulhu's Rage, distortion, Laid to Rest spiritual disturbance (horror on c90054) — `Scenario.vue:1883-1925, 3137-3174`. NOT kept. **Done:** in the reference panel (teleported block).
- [x] [view] Traces to Nowhere (73001): cards under the reference shown as reference cards; codex tokens sealed on the reference — `Scenario.vue:1792-1798`. NOT kept. **Done:** in the reference panel (cards under the reference, sealed tokens).
- [x] [choice] Carcosa "heeded Daniel's warning" Hastur recorder and Dark Matter "Unspeakable Oath" recorder: one click = 1 horror to the seat's investigator via `updateGameRaw` (no question) — `Scenario.vue:1386-1429, 3198-3221`. NOT kept. **Done:** in the reference panel (teleported block).
- [x] [view] Blob That Ate Everything (c85001) reality-acid badges (no food, gibberish, no cross commits, no timekeeping, no discard piles, voice) with tooltip details — `Scenario.vue:1316-1384, 3278-3291`. NOT kept. **Done:** the badge row on the bar's right side (`scenario-badges--in-bar`).
- [x] [choice] Blob lights switch: anchor span in the badge bar + floating teleported button positioned on it, emits `toggleRealityAcidLight` — `Scenario.vue:263-264, 288-294, 3307-3342`; listeners `1023-1024, 1029, 1136-1137, 1162, 1435-1442`. NOT kept. **Done:** the anchor sits in the bar's badge row; the floating button still follows it.
- [x] [view] Rain switch (c09501, html-in-canvas, extra animations; stored per game) lives only in the badge bar — `Scenario.vue:194-208, 3292-3306`. NOT kept. **Done:** in the bar's badge row.
- [x] [view] Epic Multiplayer (The Blob) shared clue pool on act 1 (contribution − spend from the event store) — `Act.vue:319-345, 503-505`. NOT kept. **Done:** a clue badge on the act banner (`epicSharedClues`, this group's pool only, as before).
- [x] [choice] Scarlet keys next to the act — `Act.vue:347-351, 642-648`. NOT kept. **Done:** stage 3: a "옆" strip; popover mounts `ScarletKey.vue`.
- [x] [view] Fate of the Vale (c10651) hides the encounter deck — `Scenario.vue:1267, 2968, 2985`; mirrored at `BottomDeckDock.vue:53-54`. Kept. **Done:** kept.
- [x] [view] Unfinished Business cards shown flipped in the victory display — `VictoryDisplay.vue:24-35`. NOT kept (CardRow from the pill shows them unflipped). **Done:** → `victoryDisplayCard` in `victoryDisplay.ts`, used by VictoryDisplay.vue and the dock.

## Other

- [ ] [view] Mobile has no top bar and no BottomDeckDock (`!isMobile` at `Scenario.vue:2803`, `Player.vue:1434-1440`); the drawer is always shown on mobile (`Scenario.vue:2818`). Deleting it removes agenda, act, encounter deck/discard, victory, scenario reference and everything above from mobile.
- [ ] [view] BottomDeckDock is per Player tab (shows the viewed seat's tab); the drawer was table-wide. Confirm a seat with no investigator (spectator/eliminated) still reaches the encounter deck/discard.
- [x] [view] Drawer also auto-opens for `game.inSetup` and `forcedShowOutOfPlay` — `Scenario.vue:2596-2598`. **Done:** moot: nothing to open on desktop; the out-of-play window keeps its own `forcedShowOutOfPlay`.
- [x] [view] `scenario-body--notifier-overlays` class on `.scenario-body` reads `showScenarioNotifierBar` (drawer state) — `Scenario.vue:1431-1433, 2647, 3812`. Remove or rewire. **Done:** now `isMobile && showScenarioNotifierBar` (and `scenario-cards--has-badges` likewise).
- [x] [view] `watchEffect` that drives `encounterDiscardPopoverShown`, `hollowedPopoverShown`, `forcedShowDiscard` and calls `hideCards()` lives outside the template — `Scenario.vue:2010-2034`. Its `hideCards()` also closes a CardRow opened from BottomDeckDock whenever choices change. **Done:** the popover refs are gone (the drawer uses DockDiscardSlot too); `hideCards()` now runs only when this seat's choices really change (a JSON signature), so another seat acting no longer closes a row the player opened.
- [x] [view] `provide('scenarioHudActions')` (openChaosBag / openEncounterDiscard / openVictory) is what BottomDeckDock injects — `Scenario.vue:2488-2497`, `BottomDeckDock.vue:31`. Keep. **Done:** kept (plus `openSpectralDiscard`).
- [x] [view] ScenarioTopBar props `shelfOpen`, `shelfAutoOpen` and emits `toggleShelf`, `openEncounterDiscard`, `openVictory`, `openChaosBag` — `ScenarioTopBar.vue:33-47`, wired at `Scenario.vue:2804-2815`. Drop together. **Done:** dropped; the bar takes `referenceHasChoice`, `referenceAutoOpen`, `referenceDrop` and emits `slotsReady`.
- [x] [view] Reality-acid focus light skips anything inside `.scenario-cards` — `src/arkham/views/Game.vue:3037`. Update the selector to the new banner region. **Done:** the selector also skips `.scenario-top-bar`.
- [x] [view] Drawer lifted above the board while an agenda treachery is slid out (`.scenario-cards:has(.treachery-group.is-revealed)`) and with badges — `Scenario.vue:3740-3747`; comment in `Agenda.vue:587-590`. **Done:** left for the mobile drawer, where Agenda.vue still draws.
- [ ] [view] Dead `.scenario-cards` CSS in `Campaign.vue:296` and `StandaloneScenario.vue:144`; `.scenario-balance-placeholder` spacer `Scenario.vue:3345-3349`.
- [x] [view] Locale keys used only by removed code (`hud.scenarioBar.showCards`, `hideCards`, `encounterDiscard`, `treacheriesCount`, `underCount`, `keysCount`, `breachesCount`, `advanceReady`). `hud.scenarioBar.victory` and `encounterDiscardPile` stay (BottomDeckDock, `Scenario.vue:2488`). **Done:** removed `showCards`, `hideCards`, `encounterDiscard`, `treacheriesCount`; `underCount`, `keysCount`, `breachesCount`, `advanceReady` are still used.

## Not sure

- Memory variant, temporal distortion, brazier and a Silent Heath victory pick: nothing in the drawer, Agenda.vue, Act.vue or the top bar names them. Brazier is Location-only (`Location.vue:335, 829`); "distortion" is only the generic count above. A Silent Heath victory pick, if one exists, would go through the generic victory-display choice.
- `anythingBesideAgendaOrAct` counts assets and stories `AttachedToAgenda` and assets `NextToAgenda` (`Scenario.vue:2517-2522`), but Agenda.vue draws neither, so they may already show nowhere.
- Events `NextToAgenda` and scarlet keys `NextToAct` are drawn but do not auto-open the drawer, so on desktop they were only visible with the shelf open.
- Whether ActionCommandDock / PhaseAndReactionDock already offer every scenario-source ability (fast, reaction, forced) that the reference card's AbilityButtons show.
- Whether In the Shadows investigators being passed `choices=[]` is deliberate (not choosable there).
- Out-of-play window (`Scenario.vue:2650-2666`) also lists void and pursuit enemies. Maybe the drawer copies are redundant.
