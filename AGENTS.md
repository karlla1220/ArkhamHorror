# Project instructions (frontend-ux-redesign)

Shared by every agent (Claude Code reads it through `CLAUDE.md`).

## What the frontend is
The frontend is an interpreter of backend messages. The Haskell backend implements the rules and is treated as complete; the frontend shows its state and questions in a human-friendly way. Simpler frontend = fewer bugs.

## Every behaviour is reproducible from backend state
- What a seat sees must follow from what the backend holds: game state, each seat's question, the log. The same backend state gives the same screen for that seat after a reload, a reconnect, a replay or an undo.
- Two known exceptions, both workarounds for things the same-screen rule can't express: another seat's hover (shared focus over the Focus channel) and the playback of new log lines (the big centre card, effects on the map). They are transient and not reproduced on reload. Build nothing else on them: no behaviour may depend on a hover having been seen or a playback having been shown.
- Playback explains why the next question was asked, so it may delay when that question shows until it finishes. It never changes what is asked, and what it tells must also be readable from state (the log tail), so a reload shows the same information without the playback. The unit is one log row of a shown kind, played in log order whatever caused it; the row's block only adds a cause when one is known.
- No time-window guesses about what the engine did. Timers may pace presentation; they never decide meaning.
- Don't fill in what a message lacks. If the backend doesn't say it, leave it unsaid.

## One rule per backend case
- Classify each backend sum type (Question, Message, AbilityType, Source, Target…) once, in `frontend/src/arkham/interpreter/`, with an exhaustive `switch` on `tag` (a `never` check, no silent `default`).
- Components render `ActionHubViewModel` (`useActionHub`); they don't re-classify raw `game.question` or Message tags. Which surface owns a question is `hub.surface`; what a choice is, its `kind`.
- Prefer one display path explained in its code over a new rule here: when a case needs special handling, unify the path and comment the why where it lives.

## Working rules
- Frontend-only unless the user asks for a backend change.
- Keep existing CSS class names (many files are shared with upstream; the harness selects on `--can-interact`). Use the tokens in `frontend/src/styles/tokens.css` (`--usable`, `--hovered`, `--threat`) instead of colour literals.
- Commit verified chunks without asking; never push.

## Delegating to another thread
- When you open a thread or worktree for a task, tell it in the first message to **send its final result back to your thread** (give your threadId and environmentId), and to say "don't merge; the parent merges". A launched thread does not report back by itself, so without this the parent never hears it finished.
