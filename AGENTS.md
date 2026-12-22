# Project instructions

Shared by every agent (Claude Code reads it through `CLAUDE.md`).

## Language
- Reply to the user in Korean, every time: also when these instructions, tool output or a child thread's report are in English, and when relaying such a report. Code comments and commit messages stay English.

## What the frontend is
The frontend is an interpreter of backend messages. The Haskell backend implements the rules and is treated as complete; the frontend shows its state and questions in a human-friendly way. Simpler frontend = fewer bugs.

## Every behaviour is reproducible from backend state
- What a seat sees must follow from what the backend holds: game state, each seat's question, the log. The same backend state gives the same screen for that seat after a reload, a reconnect, a replay or an undo.
- Two known exceptions, both workarounds for things the same-screen rule can't express: another seat's hover (shared focus over the Focus channel) and the playback of new log lines (재생 모달, 재생 단계진행, 재생 장면, effects on the map). They are transient and not reproduced on reload. Build nothing else on them: no behaviour may depend on a hover having been seen or a playback having been shown.
- Playback explains why the next question was asked, so it may delay when that question shows until it finishes. It never changes what is asked, and what it tells must also be readable from state (the log tail), so a reload shows the same information without the playback. The unit is one log row of a shown kind, played in log order whatever caused it; the row's block only adds a cause when one is known. One exception, a volley: one effect's damage rows on several enemies that arrive together (same source, same block, nothing but their defeats between: `damageVolley`) play as two beats, the ones left standing hit on the board together (overlapping), then the ones killed going down together in one face-off. One more unit, after an update's rows: a damage assignment asked for the first time (할당 전 재생, `firstAssignments`) plays its hit before its question shows -- an enemy attack's as the cut-in's lunge, on from the wind-up the attack's row played (a window between, which may cancel the attack, comes after the wind-up); the question's totals tell the same after a reload. And a "reveal N, choose M" outside a test (`openDrawTokens`, the bag's open draw): its tokens come by the reel before the seat is asked to choose, the choice screen showing them after a reload; the row it leaves names only the kept ones and plays small. And one read off state, not a row: each point of an assignment as it is put down (할당 피격) hits the card that holds more than the screen showed; its token and the meter are state's, so an undo or a reload shows them with no hit. A place blown up (`UIModifier Explosion`, state) goes off as its update arrives, and the update's rows play once it has burnt.
- No time-window guesses about what the engine did. Timers may pace presentation; they never decide meaning.
- Don't fill in what a message lacks. If the backend doesn't say it, leave it unsaid.

## One rule per backend case
- Classify each backend sum type (Question, Message, AbilityType, Source, Target…) once, in `frontend/src/arkham/interpreter/`, with an exhaustive `switch` on `tag` (a `never` check, no silent `default`).
- Components render `ActionHubViewModel` (`useActionHub`); they don't re-classify raw `game.question` or Message tags. Which surface owns a question is `hub.surface`; which screen draws it, and only that one, `questionScreen`; what a choice is, its `kind`.
- Prefer one display path explained in its code over a new rule here: when a case needs special handling, unify the path and comment the why where it lives.
- Answer every combination the backend can send, whether or not a real game has reached it yet: each Question shape with any mix of choice kinds has a screen that draws it, a fallback included. The protocol samples (`tests/fixtures/protocol/samples.json`, one per constructor; the `ChooseOne` family carries every UI kind at once) check this; the question corpus (`harness/corpus`) shows the combinations real play reaches.

## Terms
Use these words in code comments, threads and review requests. Code names stay as they are.

From backend state (reproducible):

| Term | Meaning | Code |
|---|---|---|
| 서피스 (surface) | The one screen that owns a seat's question | `hub.surface`; table in `frontend/src/arkham/interpreter/README.md` |
| 포커스 화면 (focus stage) | The shared shell of the modal surfaces | `FocusStage.vue` |
| 공개 (reveal) | A card the backend reveals (`GameCard` / `GameCardOnly`). Every seat shows it and closes its own with 계속; a Hidden or Peril card only the seat `GameCardOnly` names | `CardRevealFocusModal.vue` (not the surface `cardReveal`, which is a `Read` / `ChooseOneWizard` question, drawn by the 선택 창) |
| 선택 창 (choice window) | The fallback for every question no other surface draws (story reads, amounts, searches, focused cards and tokens, a skill test's buttons outside its screen), on the 전체 선택 화면 (it was upstream's draggable window until 2026-12-15) | `ChoiceModal.vue` → `Question.vue` |
| 격발 창 (trigger window) | A timing window's triggers, which hold the game until answered: a sheet in the centre (from the bottom on a phone) over the live board. An action window's triggers, beside everything else the seat can do, stay in the reaction dock at the top right. With a token or cards face up (a reveal outside a test) it is the reveal's own screen: what is face up first, the triggers under it, on the 전체 선택 화면 | surface `triggers`, `TriggerFocusModal.vue`; the dock `PhaseAndReactionDock.vue` |
| 누름 안내 (press hint) | The line shown where a press did nothing because this seat's question comes first; the screen that asks, or its pill, lights once. Which line follows from the question | `PressHint.vue`, `answerFirstKey` |
| 위험 카드 (hidden Peril) | A Peril card another seat is resolving: until it resolves, this seat sees neither the card (an encounter back named 위험 카드 on the test and 시선) nor what it asks (the waiting indicator says only that it is being resolved). The log's rows, and their playback, name it 위험 카드 as well | `hiddenPerils` in `interpreter/peril.ts`, `seatEntry` |
| 진행 장면 (advance spotlight) | An agenda or act being resolved | surface `agendaAct` |
| 대기 표시 (waiting indicator) | Whom the table waits on: turn indicator, tab light, choice mirror | `seatQuestions`, `TurnIndicator.vue`, `TabBusyLight.vue` |
| 알약 (pill) | A minimised focus stage, stacked at the board's top-right | `MinimizedPill.vue` |
| 판정 기록 (test feed) | The log rows inside the skill-test screen | `SkillTestFocusModal.vue` |
| 시나리오 칩 (scenario chip) | The scenario's name at the top bar's left; a press opens its reference | `ScenarioTopBar.vue` `.stb-scenario-chip` |
| 참조 패널 (reference panel) | On PC, the panel under the chip: the reference card with its counters, keys and sealed tokens, its abilities as 선택지 줄 under it | `.stb-reference-panel` |
| 참조 카드 보기 (reference card view) | On a phone, the card view the chip opens: the same block in the art, the abilities as its rows | `CardSheet` (`phoneReference`) |
| 선택지 줄 (choice row) | One text choice as Screen rules' Text choices draw it (`동사 · 대상 (비용)`): the rows of the action list, the card view and every choice screen | `WideCardTile`, `.card-sheet__action` |
| 전체 선택 화면 / 대상 시트 / 바 | The three sizes of screen (Screen rules below) | `FocusStage.vue` |
| UI 카탈로그 (UI catalog) | Every screen on every device side by side, grouped by surface: the reference for unifying the theme | `harness/e2e/catalog.mjs` → `out/ui-catalog/index.html` |

Transient, not reproduced on reload (the two exceptions above):

| Term | Meaning | Code |
|---|---|---|
| 재생 (playback) | New log rows played back: 재생 모달 / 재생 단계진행 / 재생 장면 and map rings | `useLogPlayback.ts`, `ActionAnnouncer.vue`, `logNews.ts` |
| 재생 모달 (playback modal) | One played row as a small panel (who, verb, sentence, card art) beside the row's ring | `shown` rows in `LOG_PLAY_KINDS`, `ActionAnnouncer.vue` |
| 재생 단계진행 (playback phase marker) | A round or turn starting, as a big title | `marker` rows |
| 재생 장면 (playback scene) | A played row that covers the board (a phase starting, act/agenda advance, a defeat); future full-screen playback goes here | `scene` rows |
| 토큰 릴 (token reel) | Chaos tokens arriving by the slot reel: on the skill-test screen, and outside a test as a 재생 장면 on every seat. Until the last lands nothing names them: its line, the log's row (`unrevealed`), the choice mirror; the question after it shows them already standing | `fx/tokenReel.ts`; `SkillTestDuel.vue`, `fx/TokenReelRow.vue` |
| 할당 전 재생 (pre-assignment hit) | A damage assignment's first question: its hit (damage, horror or both, no tokens) on the asked investigator, every seat, before the question shows; an enemy attack's comes with the attacker's lunge, on from the wind-up of the attack's row | `firstAssignments` in `logPlayback.ts`, `ActionAnnouncer.vue` |
| 할당 피격 (assignment hit) | Each point put down in a damage assignment: a hit on that card, its token staying on the card where it fell until the assignment is done. The last one is held to be seen, and an asset it put down falls on its card (쓰러짐); an investigator's defeat is its own scene | `onArrive` in `DamageSoakModal.vue`, `pileSpot` in `fx/splitTokens.ts` |
| 시선 (peer focus) | What another seat is hovering now | `useSharedFocus.ts`, `PeerFocusMarks.vue` |

Reserved: 공지 (announcement) is the admin-written notice (`AnnouncementCard.vue`, `AnnouncementFeed.vue`). Don't use 공지/알림/announcement for anything in a game.

## Screen rules
One set of rules for every screen, phone and PC alike (decided 2026-12-15; a card to choose differs by pointer, One press below, 2026-12-20). The UI catalog shows where a screen breaks them.

- **One press.** Pressing a target opens its 대상 시트; pressing a choice in it acts. A card to choose (a search, a pile, a mulligan, a commit) is one press more for a finger: a tap opens its card view, whose button chooses; a mouse has read the card by hovering, so its click chooses at once (undo takes it back), and a click on a card that cannot be chosen does nothing (`press` of `useCardPages`). A card view opened from a choice pages left and right through the other cards the same question lets be chosen, and no others; opened only to read, through the group it was read in (`useCardPages`); with no group, it does not page. The board's cards (enemies, locations, in-play cards) share one view, `CardViewHost`: a card asks for it (`useCardView`) rather than drawing its own; it pages only when the question is a pick among cards (a target to choose), not in an action window, where every card can be chosen and each view lists its own choices. A long press does nothing more than a press; a hover only previews. Nothing relies on the browser's back: every sheet and screen closes with its own 닫기 and a press outside.
- **Three sizes of screen, no others.**
  - 전체 선택 화면: the choices are the point (mulligan, commit, search, story, amounts, deck choice, the generic choice screen). Full screen on a phone, a large centred panel on PC; same content and order. An eye toggle (a line icon, as every tool glyph: no emoji) steps it aside to show the board.
  - 대상 시트: the few things one target offers. It is the action menu: the same component, beside the target on PC, from the bottom on a phone.
  - 바: picking a target on the board itself (a location, a spawn, which hunter moves, where it moves). An instruction bar across the map's top; the board stays the point, the asking card lit with the targets. The bar lists the targets, each numbered as on the map (always: one form, no condition to get wrong).
  All three stand on FocusStage (`variant` 'full', 'modal' for the sheet or `anchor` beside a target; the bar is TargetPromptBar). A scene (`variant` 'scene': a reveal, an agenda turning, the skill test) is the scenario speaking, not one of these.
- **Fixed head and foot.** Head: one source line, the title (what is chosen), tools (👁, minimise). Foot: confirm / done / skip. Neither scrolls; only the choices between them do. A button never hides under the list or the hand.
- **Cards are chosen as cards.** Card choices show the card's face in a grid, the picked ones marked. Mulligan, commit and search share this one form. The choice window groups them by where they are (손에서, 덱에서, 플레이 중), and takes them from the question alone; what a search still holds that cannot be chosen stands under them, folded when it is more than a screen, named by what is searching.
- **Text choices.** One row height, at most two lines; a row with a card shows its art in the same slot as every other, a row with none a small icon slot (not the art's width left empty). Wording `동사 · 대상 (비용)`; the engine's own label goes underneath; window tags and other engine terms are never shown. Order: basic actions, card abilities, others, then done / skip under a rule.
- **No flicker, no shift.** Marking or unmarking a choice changes only its mark: nothing remounts, nothing reflows, no row or panel moves, counts update in place. A card's mark may lift that card a little (a transform, as a committed card stands 8px out of the commit grid): its place and every other one's stay. Layout only changes when the question changes.
- **Dark, candlelit.** The paper colours imagine a table lit by a candle in the dark: panels and screens are dark (the obsidian tokens, a warm glow at most), parchment is only for what is lit on them (a choice row, a card, a recipient). No bright panel.
- **Say what to press to read a card.** A card shown too small to read (a phone's source card, a thumbnail) wears a magnifier (with 카드 보기 where there is room), and a press on it opens its card view (CardSheet). With a mouse the hover overlay does this.
- **Type.** Korean body text is left-aligned with `word-break: keep-all`, never justified. Three roles only (decorative title, body, numbers), from the tokens.

## Working rules
- Frontend-only unless the user asks for a backend change.
- Game-board UI lives in `frontend/src/arkham/ux/` (leave `frontend/src/arkham/components/` and `frontend/src/arkham/views/Game.vue` untouched for upstream merges). Backend additions go in `backend/arkham-api/library/FrontendUx.hs` with minimal hooks. See `docs/upstream-sync.md` when syncing `official/main`.
- Keep existing CSS class names (many files are shared with upstream; the harness selects on `--can-interact`). Use the tokens in `frontend/src/styles/tokens.css` (`--usable`, `--hovered`, `--threat`) instead of colour literals.
- Settle how before building: say what is wrong and how you would fix it (the rule in plain words, and the alternatives), then wait for the user's decision. Until then change no code and commit nothing, bug fixes included. A question about an approach ("isn't this too complex?") is a discussion, not a go-ahead.
- Once the approach is decided, commit verified chunks without asking; never push.

## Delegating to another thread
- When you open a thread or worktree for a task, tell it in the first message to **send its final result back to your thread** (give your threadId and environmentId), and to say "don't merge; the parent merges". A launched thread does not report back by itself, so without this the parent never hears it finished.
