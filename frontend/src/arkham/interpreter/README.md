# interpreter/

The frontend's reading of the backend's questions. It does two things, and only these:

1. **Message → what this choice is.** `classifyChoice` gives every backend choice one
   `InterpretedChoice` with a `kind` (exhaustive `switch` on `Message.tag`).
2. **Question → which surface owns it.** `decideSurface` gives every seat one `Surface`.

Components render the hub (`useActionHub`) and filter `hub.allChoices` by `kind`
(plus `actionCategory` / `triggerKind`). They don't re-classify raw questions or messages.

## Types

```ts
type ChoiceKind =
  | 'action'      // a button of the action dock; actionCategory says which (endTurn too)
  | 'trigger'     // a triggered ability or a fast play; triggerKind says which
  | 'skip'        // passes a timing window: SkipTriggersButton, Done in a window
  | 'startTest'   // StartSkillTestButton; sourceRef is the investigator testing
  | 'applyResults' // SkillTestApplyResultsButton
  | 'commit' | 'uncommit'  // a card into / back out of the skill test
  | 'soak'        // damage or horror onto an investigator or asset
  | 'target'      // a chip on the target bar
  | 'option'      // a button of the question's own screen (isSkipOrDone marks Done)
  | 'fallback'    // nothing above fits: shown as a plain button, never dropped

type Surface =
  | 'idle' | 'actions' | 'triggers' | 'forcedTriggers'
  | 'skillTest' | 'damageAssignment' | 'cardReveal' | 'structuredPicker'
  | 'dedicatedScreen' | 'agendaAct' | 'targetPrompt' | 'genericChoice'
```

## Kind table (backend constructor → kind)

| Message | kind |
|---|---|
| EndTurnButton | action (endTurn) |
| SkipTriggersButton | skip |
| StartSkillTestButton | startTest (sourceRef: its investigator) |
| SkillTestApplyResultsButton | applyResults |
| FightLabel(+WithSkill), EvadeLabel(+WithSkill), EngageLabel | action; target when asked inside an action already under way (not a player window, and `inAction` or no EndTurn beside it) |
| ComponentLabel / AuxiliaryComponentLabel, Damage/HorrorToken | soak (every component label: `tokenType`, `auxiliary`) |
| — InvestigatorDeckComponent | action (draw) |
| — ResourceToken on an investigator, in a player window | action (resource) |
| — any other token | action (cardAbility) in a player window, else target |
| AbilityLabel | by AbilityType (below) |
| TargetLabel: commits / uncommits during a test | commit / uncommit |
| — a hand card played outside a window, or in a player window | action (playCard) |
| — a hand card played in a window | trigger (fast) |
| — an in-play location in a player window | action (move) |
| — `extendSearchDeck` | option |
| — unresolved target | fallback |
| — anything else | target |
| Done | skip in a non-player window, else option |
| EffectActionButton, ScenarioLabel | action (cardAbility) in a player window, else option |
| Label (FinishedWithMulligan marks it), InvalidLabel, TooltipLabel, CostLabel, Info, SkillLabel(+WithLabel), CardLabel, CardPile, ChaosTokenLabel, TokenGroupChoice, PortraitLabel, ConnectionLabel, TarotLabel | option |
| KeyLabel, GridLabel | target |

| AbilityType (Objective / DelayedAbility unwrapped) | kind |
|---|---|
| Objective | trigger (objective) |
| ActionAbility, ServitorAbility | action (category from its actions) |
| Forced*, SilentForced, Haunted, Cosmos, CustomKeywordAbility | trigger (forced) |
| ReactionAbility, CustomizationReaction | trigger (reaction) |
| ConstantReaction (no printed icon) | trigger (constant), in the reactions' bucket |
| FastAbility | trigger (fast) |
| AbilityEffect | action (cardAbility) in a player window, else trigger (other) |
| ConstantAbility | trigger (other) |

## Render form (generic choice screen)

`choiceForm(message)` (`choiceDisplay.ts`) names how `GenericChoiceModal` draws an
`option` / `target` / `fallback` choice, one exhaustive `switch` on `Message.tag`:

| Message | form |
|---|---|
| Info, CardLabel, PortraitLabel, ChaosTokenLabel, TarotLabel, ConnectionLabel | info, card, portrait, chaosToken, tarot, connection (a grid each) |
| Done | done (the footer) |
| Label, TooltipLabel, CostLabel, InvalidLabel, SkillLabel, SkillLabelWithLabel, AbilityLabel | label, tooltip, cost, invalid, skill, skillWithLabel, ability (option list) |
| any other | entity (option list: named and thumbnailed from its refs) |

## Surface table (question → surface), first match wins

| # | when (backend tags) | surface |
|---|---|---|
| 1 | no question | skillTest while a test is open, else idle |
| 2 | a soak choice (Damage/HorrorToken component) | damageAssignment |
| 3 | a deck or campaign setup question (`isDedicatedScreen`) | dedicatedScreen |
| 4 | Read, ChooseOneWizard | cardReveal |
| 5 | ChooseAmounts / dropdown / supplies / destiny (`isStructuredPicker`) | structuredPicker |
| 6 | no choices | as row 1 |
| 7 | a test is open and the question is the test's (`questionConcernsSkillTest`: its controls, a commit, an ability at a skill-test window, the test's fast window) | skillTest |
| 8 | PlayerWindowChooseOne | genericChoice if an option or fallback is in it, else actions |
| 9 | a timing window, or a trigger in it | genericChoice if an option or fallback, else targetPrompt if a target, else forcedTriggers if every choice is a forced trigger, else triggers (both in the centre, `TriggerFocusModal`; the reaction dock holds only an action window's) |
| 10 | an action in it, no option but Done | actions (a triggered action: Ursula's investigate, also inside a test) |
| 11 | a target, no fallback, no option but Done | targetPrompt |
| 12 | the only choice finishes the mulligan | targetPrompt |
| 13 | an option, fallback or target | genericChoice |
| 14 | a skip is all there is | triggers |
| 15 | anything else (the test's own buttons with no test open) | genericChoice |

Then, per viewer: an agenda/act being resolved (`agendaActSpotlight`) makes it `agendaAct`.

## Screen (surface → the one component that draws it)

`questionScreen(game, playerId)` names it, and every screen that draws questions asks it whether the
question is its own (the smoke test mounts them all and counts one). What lies face up (`faceUp`:
tokens revealed outside a test, cards shown) changes the screen, never adds one:

| surface | nothing face up | tokens or cards face up |
|---|---|---|
| triggers, forcedTriggers | TriggerFocusModal: its sheet or scene | TriggerFocusModal as the reveal: what lies face up, the triggers under it, the skip at its foot |
| genericChoice | GenericChoiceModal (TargetPromptBar when `targetsOnMap`; ChoiceModal for what it defers) | ChoiceModal |
| targetPrompt, a triggered action | TargetPromptBar | ChoiceModal |
| cardReveal, structuredPicker | ChoiceModal | ChoiceModal |

A discard pile or a revealed deck top that every trigger is about opens its own list instead (`pile`).

A search's found cards (`foundCards`) are state of their own: the engine holds them until what the
search played has resolved, so a question asked meanwhile may be about anything. Nothing asks whether
a question is the search's. While they are there a pick that is not on the map is ChoiceModal's: the
cards the question points at to choose, grouped by where they are (`cardPlace`), the found ones it does
not point at under them. The trigger window and the map's bar do not show them.

Within `targetPrompt` and `genericChoice`, `targetsOnMap` says where it is picked: every choice
a target the map draws (a location, or an enemy at one), a plain button or the done/skip → on the
map (its other cards dim, the asking card stays lit, a bar across the map's top asks and holds the
buttons, over the targets listed and numbered as on the map); anything else → the list in front.

Rows 8–15 read which kinds a question holds, not only its own tag: the backend asks a
triggered action, a target pick and a menu all as `ChooseOne`, so the kinds (each read
off a message tag) are what tells them apart. No row counts choices except row 12.

## Hub fields: old → new

| old | new |
|---|---|
| `windowKind`, `focusMode`, `activeFocusSurface` | `surface` |
| `primarySlot`, `secondarySlots` | `kind` |
| `actionDock` (13 buckets) | `kind === 'action'`, grouped by `actionCategory` (`choicesForCategory`) |
| `reactionStack` (5 buckets + skip + windowTags) | `reactionStackOf(hub, muted)` (a muted card leaves a window with no skip): `kind === 'trigger'` by `triggerKind`, `kind === 'skip'` (shared by the reaction dock and the skill test screen) |
| `handChoices` | removed (no reader) |
| `skillTestCommitChoices`, `skillTestUncommitChoices` | `kind === 'commit'`, `'uncommit'` |
| `skillTestControls` | `kind === 'startTest'`, `'applyResults'` |
| `targetChoices`, `focusChoices`, `fallbackChoices` | `kind === 'target'`, `'option'`, `'fallback'` |
| `damageAssignment.choices`, `.doneChoice` | `kind === 'soak'` (recipient `targetRef`, `tokenType`, `auxiliary`); the choice marked `isSkipOrDone` |
| raw `ComponentLabel.component.tokenType` (HUD chips) | `tokenType` on the choice; `auxiliary` marks AuxiliaryComponentLabel |
| `damageAssignment` {damage, horror, attackerId} | kept (question-level numbers) |
| `seatQuestions[].windowKind` | `seatQuestions[].surface` |
| `conservation` | kept: every index gets a kind; fallbacks listed |
| `agendaAct`, `seatQuestions`, `attackingEnemyIds` | kept, computed once per game state (`interpretTable`) |

## Once per game state

`interpretTable(game)` interprets every seat once (cached on the game object, which the
store replaces, never mutates, on every update). `interpretSeatOf(game, playerId)` hands
out one seat's reading; `interpretGameChoices(game, viewer)` adds the viewer's table
view (agendaAct, seatQuestions, attackingEnemyIds). `seatMirrorRows`, `sharedLeadChoice`,
the modal predicates, the table-status hub and the generic modal's lead view all read
the shared seats.

`conservation` checks that every backend index got exactly one kind (fallbacks listed).
It does not yet check that the owning surface shows every kind it holds.
