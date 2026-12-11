# Project instructions (frontend-ux-redesign)

Shared by every agent (Claude Code reads it through `CLAUDE.md`).

## What the frontend is
The frontend is an interpreter of backend messages. The Haskell backend implements the rules and is treated as complete; the frontend shows its state and questions in a human-friendly way. Simpler frontend = fewer bugs.

## Every behaviour is reproducible from backend state
- What a seat sees must follow from what the backend holds: game state, each seat's question, the log. The same backend state gives the same screen for that seat after a reload, a reconnect, a replay or an undo.
- Two known exceptions, both workarounds for things the same-screen rule can't express: another seat's hover (shared focus over the Focus channel) and the playback of new log lines (the big centre card, effects on the map). They are transient and not reproduced on reload. Build nothing else on them: no behaviour may depend on a hover having been seen or a playback having been shown. A message the backend itself sends to the seats (e.g. a `GameCard` / `GameCardOnly` reveal) is not one of these workarounds; it may hold a question like any backend surface.
- Playback explains why the next question was asked, so it may delay when that question shows until it finishes. It never changes what is asked, and what it tells must also be readable from state (the log tail), so a reload shows the same information without the playback. The unit is one log row of a shown kind, played in log order whatever caused it; the row's block only adds a cause when one is known.
- Never drive a seat's UI from another client's ephemeral UI state (e.g. "the drawer pressed 계속" sent over the Focus channel). The Focus channel is only for showing what a seat is looking at right now.
- No time-window guesses about what the engine did (`Date.now()` within N ms, "the message that arrived first"). Timers that only pace presentation (an announcement or another seat's reveal shown for a fixed time) are fine; deciding meaning by timing is not.
- Don't fill in what a message lacks. If the backend doesn't say it, leave it unsaid.

## One rule per backend case
- Classify each backend sum type (Question, Message, AbilityType, Source, Target…) once, in `frontend/src/arkham/interpreter/`, with an exhaustive `switch` on `tag` (a `never` check, no silent `default`).
- Components render `ActionHubViewModel` (`useActionHub`); they don't re-classify raw `game.question` or Message tags. Which surface owns a question is `activeFocusSurface`.
- Wire tags of pattern-synonym constructors arrive wrapped (`SkillTestMessage{SkillTestResultOptions_}`); read them through `collectMessageTags`.

## Working rules
- Frontend-only unless the user asks for a backend change.
- Keep existing CSS class names (many files are shared with upstream; the harness selects on `--can-interact`). Use the tokens in `frontend/src/styles/tokens.css` (`--usable`, `--hovered`, `--threat`) instead of colour literals.
- Commit verified chunks without asking; never push.

## Delegating to another thread
- When you open a thread or worktree for a task, tell it in the first message to **send its final result back to your thread** (give your threadId and environmentId), and to say "don't merge; the parent merges". A launched thread does not report back by itself, so without this the parent never hears it finished.
