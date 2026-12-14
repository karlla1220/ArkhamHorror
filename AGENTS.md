# Project instructions (frontend-ux-redesign)

Shared by every agent (Claude Code reads it through `CLAUDE.md`).

## What the frontend is
The frontend is an interpreter of backend messages. The Haskell backend implements the rules and is treated as complete; the frontend shows its state and questions in a human-friendly way. Simpler frontend = fewer bugs.

## Every behaviour is reproducible from backend state
- What a seat sees must follow from what the backend holds: game state, each seat's question, the log. The same backend state gives the same screen for that seat after a reload, a reconnect, a replay or an undo.
- Two known exceptions, both workarounds for things the same-screen rule can't express: another seat's hover (shared focus over the Focus channel) and the playback of new log lines (재생 모달, 재생 단계진행, 재생 장면, effects on the map). They are transient and not reproduced on reload. Build nothing else on them: no behaviour may depend on a hover having been seen or a playback having been shown.
- Playback explains why the next question was asked, so it may delay when that question shows until it finishes. It never changes what is asked, and what it tells must also be readable from state (the log tail), so a reload shows the same information without the playback. The unit is one log row of a shown kind, played in log order whatever caused it; the row's block only adds a cause when one is known.
- No time-window guesses about what the engine did. Timers may pace presentation; they never decide meaning.
- Don't fill in what a message lacks. If the backend doesn't say it, leave it unsaid.

## One rule per backend case
- Classify each backend sum type (Question, Message, AbilityType, Source, Target…) once, in `frontend/src/arkham/interpreter/`, with an exhaustive `switch` on `tag` (a `never` check, no silent `default`).
- Components render `ActionHubViewModel` (`useActionHub`); they don't re-classify raw `game.question` or Message tags. Which surface owns a question is `hub.surface`; what a choice is, its `kind`.
- Prefer one display path explained in its code over a new rule here: when a case needs special handling, unify the path and comment the why where it lives.
- Answer every combination the backend can send, whether or not a real game has reached it yet: each Question shape with any mix of choice kinds has a screen that draws it, a fallback included. The protocol samples (`tests/fixtures/protocol/samples.json`, one per constructor; the `ChooseOne` family carries every UI kind at once) check this; the question corpus (`harness/corpus`) shows the combinations real play reaches.

## Terms
Use these words in code comments, threads and review requests. Code names stay as they are.

From backend state (reproducible):

| Term | Meaning | Code |
|---|---|---|
| 서피스 (surface) | The one screen that owns a seat's question | `hub.surface`; table in `frontend/src/arkham/interpreter/README.md` |
| 포커스 화면 (focus stage) | The shared shell of the modal surfaces | `FocusStage.vue` |
| 공개 (reveal) | A card the backend reveals (`GameCard` / `GameCardOnly`). Every seat shows it and closes its own with 계속 | `CardRevealFocusModal.vue` (not the surface `cardReveal`, which is a `Read` / `ChooseOneWizard` question, drawn by the 선택 창) |
| 선택 창 (choice window) | Upstream's draggable window: the fallback for every question no redesigned surface draws (story reads, amounts, searches, focused cards and tokens, a skill test's buttons outside its screen) | `ChoiceModal.vue` → `Question.vue` |
| 진행 장면 (advance spotlight) | An agenda or act being resolved | surface `agendaAct` |
| 대기 표시 (waiting indicator) | Whom the table waits on: turn indicator, tab light, choice mirror | `seatQuestions`, `TurnIndicator.vue`, `TabBusyLight.vue` |
| 알약 (pill) | A minimised focus stage, stacked at the board's top-right | `MinimizedPill.vue` |
| 판정 기록 (test feed) | The log rows inside the skill-test screen | `SkillTestFocusModal.vue` |
| UI 카탈로그 (UI catalog) | Every screen on every device side by side, grouped by surface: the reference for unifying the theme | `harness/e2e/catalog.mjs` → `out/ui-catalog/index.html` |

Transient, not reproduced on reload (the two exceptions above):

| Term | Meaning | Code |
|---|---|---|
| 재생 (playback) | New log rows played back: 재생 모달 / 재생 단계진행 / 재생 장면 and map rings | `useLogPlayback.ts`, `ActionAnnouncer.vue`, `logNews.ts` |
| 재생 모달 (playback modal) | One played row as a small panel (who, verb, sentence, card art) beside the row's ring | `shown` rows in `LOG_PLAY_KINDS`, `ActionAnnouncer.vue` |
| 재생 단계진행 (playback phase marker) | A round or turn starting, as a big title | `marker` rows |
| 재생 장면 (playback scene) | A played row that covers the board (a phase starting, act/agenda advance, a defeat); future full-screen playback goes here | `scene` rows |
| 시선 (peer focus) | What another seat is hovering now | `useSharedFocus.ts`, `PeerFocusMarks.vue` |

Reserved: 공지 (announcement) is the admin-written notice (`AnnouncementCard.vue`, `AnnouncementFeed.vue`). Don't use 공지/알림/announcement for anything in a game.

## Working rules
- Frontend-only unless the user asks for a backend change.
- Keep existing CSS class names (many files are shared with upstream; the harness selects on `--can-interact`). Use the tokens in `frontend/src/styles/tokens.css` (`--usable`, `--hovered`, `--threat`) instead of colour literals.
- Commit verified chunks without asking; never push.

## Delegating to another thread
- When you open a thread or worktree for a task, tell it in the first message to **send its final result back to your thread** (give your threadId and environmentId), and to say "don't merge; the parent merges". A launched thread does not report back by itself, so without this the parent never hears it finished.
