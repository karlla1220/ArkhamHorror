# Frontend verification harness

Lightweight CLI for driving the Arkham frontend through real game flows so a
Claude session can verify UI changes (refactors, especially mega-component
splits) without breaking gameplay.

The harness itself is the boring half — auth, game creation, raw-message
debug, snapshot bookkeeping. Browser driving is the other half and is done by
Claude via the Chrome DevTools MCP. The two halves talk through:

- `node harness/cli.mjs ...` — the CLI Claude shells out to
- `harness/.state.json` — token + most-recent game id (gitignored)
- `harness/snapshots/{baseline,current}/<name>.png` — screenshots Claude saves
  with `take_screenshot --filePath`

## Prerequisites

- Backend up: `cd backend && make api.watch` (listens on `127.0.0.1:3002`)
- Frontend up: `cd frontend && npm run dev` (listens on `127.0.0.1:8080`)
- Chrome with remote debugging on `:9222`, isolated profile so it doesn't
  touch your personal browser:

  ```bash
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    --remote-debugging-port=9222 \
    --user-data-dir=/tmp/chrome-arkham-harness \
    --no-first-run --no-default-browser-check --no-startup-window &
  ```

## CLI commands

All commands are runnable from `frontend/`:

```bash
node harness/cli.mjs login                           # bootstrap auth + cache token
node harness/cli.mjs whoami                          # verify session
node harness/cli.mjs state                           # dump .state.json
node harness/cli.mjs clear-state                     # wipe cached token + game id
node harness/cli.mjs new-game scenario <id>          # create a game (e.g. 01104)
node harness/cli.mjs new-game campaign <id>          # create from a campaign id
node harness/cli.mjs game-url [gameId]               # print frontend URL
node harness/cli.mjs raw <gameId> '<json>'           # send raw debug Message
node harness/cli.mjs diff [name]                     # compare baseline vs current
```

`new-game` and `game-url` print URLs in the form
`http://localhost:8080/#/games/<id>` — hash-router routes are required.

## Auth bootstrap

`login` tries `POST /authenticate` with the harness credentials, and on 4xx
falls back to `POST /register` to create the user. The resulting JWT is cached
in `.state.json` and reused on subsequent runs.

Defaults can be overridden with env vars: `HARNESS_USER`, `HARNESS_EMAIL`,
`HARNESS_PASSWORD`, `HARNESS_API_BASE`, `HARNESS_FRONTEND_BASE`.

## End-to-end loop a Claude session runs

1. **Prime auth in the browser.** Navigate to the frontend, set `arkham-token`
   in `localStorage` to the cached harness token:

   ```js
   localStorage.setItem('arkham-token', '<token from `harness state`>')
   ```

2. **Create a known game state.**

   ```bash
   node harness/cli.mjs new-game scenario 01104
   ```

3. **Navigate to it.** Use the URL the previous command printed.

4. **Install the in-page error trap.** Run this once after navigation,
   *before* driving interactions:

   ```js
   window.__harnessErrors = []
   window.addEventListener('error', e => window.__harnessErrors.push({kind:'error', message: e.message}))
   window.addEventListener('unhandledrejection', e => window.__harnessErrors.push({kind:'unhandledrejection', message: String(e.reason)}))
   ```

   (or import the same body from `harness/checks/dom.mjs#installErrorTrap`)

5. **Capture a baseline.** Take a screenshot for each significant view:

   ```
   mcp__chrome-devtools__take_screenshot --filePath frontend/harness/snapshots/baseline/<name>.png
   ```

6. **Drive interactions.** Click, drag, fill — using the snapshot's `uid`s.
   Between steps check `window.__harnessErrors` and `list_console_messages`.

7. **Refactor the code.**

8. **Repeat steps 1–6 with the refactored code,** saving screenshots to
   `snapshots/current/`.

9. **Diff.**

   ```bash
   node harness/cli.mjs diff
   ```

   `identical` ⇒ pixels match exactly; `differs` ⇒ eyeball the two files.
   (Pixel-level diffing is a follow-up, see "Roadmap" below.)

## Files

```
harness/
├── cli.mjs                 # entry point — `node harness/cli.mjs <cmd>`
├── lib/
│   ├── api.mjs             # fetch wrappers (auth, games, raw)
│   ├── config.mjs          # base URLs, harness user, paths
│   └── state.mjs           # .state.json reader/writer
├── flows/
│   ├── login.mjs           # ensureLogin() — authenticate-or-register
│   └── newGame.mjs         # createGame(), sendRaw()
├── checks/
│   ├── dom.mjs             # browser-side script strings (count, expectCount,
│   │                       #   gameStructure, installErrorTrap, readErrors)
│   └── screenshot.mjs      # save(kind, name, base64), diff(name)
├── snapshots/
│   ├── baseline/           # committed reference shots
│   └── current/            # gitignored, regenerated each run
└── fixtures/               # (reserved for saved game exports)
```

## Roadmap (not built yet)

- **Pixelmatch-based image diff.** Right now `diff` is byte/hash comparison —
  any rerender (timestamps, animations, anti-aliasing) shows up as `differs`.
  Adding `pixelmatch` + `pngjs` would give a threshold-based comparison and
  emit a third "diff highlight" PNG.
- **Pre-baked fixture for the mega-components.** Save snapshots of game state
  that exercise Scenario.vue / Question.vue / Location.vue so verifying their
  refactors becomes a one-liner.

## Multi-seat e2e scenarios (`harness/e2e`)

A Playwright script plays a whole scenario in one go: three users in three
browser windows, one game, a fixed start state and a fixed list of moves, with
the screen checked in every window after each step. It replaces driving three
windows by hand for a review round.

```bash
# once per checkout: playwright 1.65.2 matches the cached chromium-1255
# (a worktree whose node_modules is a symlink: install next to the harness instead)
npm install --no-save --prefix harness playwright@1.65.2

# serve the branch under test (any checkout), proxied to the API on :3002;
# this config keeps vite's dependency cache out of the shared node_modules
(cd <checkout>/frontend && npx vite --config <this checkout>/frontend/harness/e2e/vite.config.mjs --port 8301)

node harness/e2e/run.mjs gathering-regression --base http://127.0.0.1:8301 [--headed] [--until <n>]
node harness/e2e/run.mjs all --base http://127.0.0.1:8301          # every scenario, ~5 min on 12 cores
node harness/e2e/run.mjs act-advance card-commit --base …           # a list
```

Exit code 0 means every step of every scenario passed. Each scenario writes
`harness/e2e/out/<scenario>-<time>/report.md` (steps, pass/fail, time, notes,
reload checks, product bugs flagged) with screenshots of every window for key
steps and failures, each window's recorder trace and each reload check's
before/after view. A run of more than one scenario also writes
`out/run-<time>.md`, one line per scenario.

| scenario | what it plays | time |
|---|---|---|
| `gathering-regression` | the round 41–46 review flow (23 steps) | ~100 s |
| `failed-skill-test` | Grasping Hands with a forced auto-fail: failure in every window, then its 3 damage | ~20 s |
| `act-advance` | 2 clues each, Daisy spends them on Trapped from her window, the act spotlight, Roland resolves it | ~45 s |
| `stop-narration` | while the voice reads, a stop button stands in the game bar: over the board (the fronts) and over the act spotlight; a press stops only that seat's voice, moves nothing in the bar, and the next passage is read again | ~20 s |
| `investigator-defeat` | an attack of opportunity defeats Roland; new lead, the enemy re-engages, play goes on | ~25 s |
| `enemy-attack-hit` | the Ghoul Minion's attack of opportunity on Roland: its row winds up, then with his assignment it lunges and hits before the assignment modal, in his window and Daisy's | ~7 s |
| `enemy-attack-dodge` | Roland Dodges that attack: its wind-up only, no lunge, hit or assignment in either window, no damage | ~7 s |
| `attack-strikes` | Roland's 3 damage on the Ghoul Priest plays 3 strikes on the board; 2 damage killing the Ghoul Minion plays the face-off, 1 strike then the finisher; a Machete's kill parts the card's halves, opaque and unturned | ~22 s |
| `swarm-pile` | A swarm host engaged with Roland is one card with a pill of its swarm; a press fans the swarm cards out, a second folds them; a Machete's hit brings the swarm card out of the pill as a scene card for the blade, in two windows | ~15 s |
| `swarm-volley` | Arming 전투 on the dock fans an engaged swarm's pill by itself, Esc folds it; one effect hitting a swarm card of each of two hosts brings both out at once, inside the map's view and clear of the cut-in band, in two windows | ~20 s |
| `card-preview` | An enemy's hover preview is painted at one place, whole in the window, at every preview size: its keywords right under a translated card, in the text panel beside an untranslated one (PC only) | ~20 s |
| `card-in-play` | The enlarged card (a mouse's preview, a phone's card view) wears what is on it: a place's shroud and clues and an ally's health and sanity over the printed ones, an enemy's and a weapon's tokens on the picture; the same after a reload and at the largest preview size | ~25 s |
| `card-commit` | Roland, Daisy and Wendy commit to Roland's test (Wendy takes hers back); the result counts them | ~25 s |
| `hide-card` | Roland hides Guard Dog from its HUD tile (a phone: from its card view), it stays hidden over a reload, and comes back out from the Hidden popover | ~7 s |
| `forced-triggers` | two Dissonant Voices on Roland fire together at the end of the round: the centre modal with one tile each (the reaction dock stays empty), then the one left as its card and 계속; both discarded | ~19 s |
| `blocking-reaction` | Roland's own window offers Forbidden Knowledge in the reaction dock and a press on the bare map says nothing; Lone Wolf as Daisy's turn begins stands in the centre, the same after a reload, and a press elsewhere says 먼저 반응 격발을 선택하세요 and lights the window (its pill once minimised), a drag of the map or another seat's press does not; on her turn Roland's fast ability stays in his dock | ~20 s |
| `muted-card` | Roland has muted Lucky! in his hand: its "would fail" window (after the token) passes without asking, said in the test screen; 되돌려서 고르기 there brings it back with the same token out (nothing redrawn), it waits for him also over a reload, and Lucky! played then turns that token's failure into a success | ~20 s |
| `muted-in-play` | Roland has muted his own investigator card: his reaction after defeating a Swarm of Rats passes without asking; an undo brings it back and it waits for him | ~25 s |
| `mute-from-window` | Roland picks Lucky! from 🔕▾ beside the skip of his Lucky! window: Lucky! is muted and the window passes; the 🔕 chip in the skill-test screen's foot then turns it back on | ~10 s |
| `mute-action-window` | Forbidden Knowledge in Roland's play, his own action window: the dock lists its fast ability with 🔕▾ and no skip; muting it there drops it from the dock while the engine still offers it | ~6 s |
| `auto-answer-unseen` | Roland fights with Cookie's Custom .32's +2 row: the enemy-first script answers the mode and enemy questions, then his muted reaction is passed; recorded every frame, no 선택 창 and no reaction tile is ever drawn; undone back to the enemy question, it is drawn, waits, and his press starts the test | ~31 s |
| `mute-hand` | a muted Lucky! carries 🔕 in Roland's hand and in the HUD's list; turned back on from that list (the one way back) | ~5 s |
| `peril-in-hand` | Curtain Call act 1: Roland draws Whispers in Your Head (Peril, Hidden, into his hand): it stands in his hand's fan as a hand card does (same width, no ability button hanging under it on a phone), only his window reveals it and the other seats see its face nowhere, a reload shows the same; its →→ lit in the threat colour, pressed (a finger: its card view; a mouse: the action list beside it) it discards for 2 actions | ~15 s |
| `peril-others` | Roland draws two Peril cards: Hunting Shadow (a choice) is revealed in his window only, the others' turn indicator says he resolves a Peril card and copies no choices, through the damage he takes, until it is discarded; Marked by the Sign (a test) is a back named 위험 카드 on their test screen, its cause card and the log with its playback, and what he looks at an encounter back over his tab; reloads show the same | ~35 s |
| `hand-ability` | Hand Hook in Roland's hand (it fights from the hand by discarding itself): lit, no button on it, a press opens its choices (a finger: the card view; a mouse: the action list beside it) with 플레이 and 전투 as separate rows; 전투 asks for the enemy to attack | ~6 s |
| `discard-ability` | Moonstone discarded from Roland's hand: the discard list alone (no choice window, no reaction dock), Moonstone lit with no button, the skip at its foot, the same after each window's reload; a press opens its choices and the reaction row plays it | ~14 s |
| `deck-top` | Roland's deck top revealed and playable (a debug effect, as Norman Withers): the deck rings with no Play or ability button on it, a press lists the deck with Flashlight pinned on top (맨 위), a press on it plays it (on touch through its card view) | ~6 s |
| `reference-ability` | The Gathering with Boon of Athena (fixture gathering-athena-3p): the auto-fail comes up in an investigation, Athena is a row of the skill test screen, no button on the reference card, the row cancels the token | ~10 s |
| `enemy-in-hand` | Ghoul Minion put hidden in Roland's hand: in the fan as a hand card, no ability button, nothing lit; a finger's press opens its card view; a reload shows the same | ~13 s |
| `mute-turn-fast` | Working a Hunch and Mind over Matter ("play during your turn") muted: the window before the token passes on its own and the test screen says so above its draw; 되돌려서 고르기 brings it back with no token drawn; the window after the token passes too, and the action window still offers both | ~18 s |

Times are on a loaded machine; a scenario whose name starts with `_` is skipped
by `all` (for probes while writing one).

**UI catalog** (`catalog.mjs`): every screen side by side on every device, grouped
by the focus screen it shows, for unifying the theme. It shoots, on each device:
each protocol fixture (`?hudFixture`: one per backend Question and UI
constructor: synthetic, the `ChooseOne` family carries every UI kind at once, to
show every combination has a screen), playing a card (the action picker with a
mouse, the card view with a finger), a pill and a mockup of `Investigator.vue`'s
unused full-card mode; the question corpus (`harness/corpus/view` from a triage
`--view`, below: the combinations real play reaches, each on its own board); the
pages outside a game (admin pages as `e2e-admin`, which the dev database marks
admin by hand: `update users set admin = true where username = 'e2e-admin'`);
and the screens before a game
starts (one Gathering walked from its deck choice to the first turn, every
device shooting each step, and a campaign's first screens). Then it adds the
latest e2e run of each scenario × device (each run's `shots.json` notes what
every screenshot shows). Run `run.mjs all --device all` first, then
`node harness/e2e/catalog.mjs --base http://127.0.0.1:8301` (`--only
fixtures|corpus|pages|setup` for one part, `--build` to rebuild the page from the shots
already there) and open `out/ui-catalog/index.html`.

**How a run is made repeatable**
- **Start state:** `fixtures/gathering-3p.json` is a game export (The
  Gathering, Roland/Daisy/Wendy, round 1, Roland's first action). It is
  imported as a WithFriends game; the users `e2e-roland`, `e2e-daisy` and
  `e2e-wendy` (made on first use) each take a seat. The export carries the
  engine's RNG seed, and the engine seeds every answer from the stored seed, so
  the same answers in the same order give the same shuffles and draws.
- **Setup:** the scenario's `setup` sends debug messages through the API, the
  same ones the in-game debug tools send (`engine.mjs` `debug`): make a card,
  put it into play (an enemy spawns, a treachery reveals), put it in a hand or
  on top of the encounter deck, place doom on the agenda or clues/damage on an
  investigator, force the next chaos tokens (a queue).
- **Moves** click what the player would click in that seat's window and wait
  until the engine took the answer. The API is used only for setup and to read
  what the engine holds.
- **Not fixed:** when websocket updates arrive and how long log playback holds
  a question. Steps never sleep for these: they poll until the engine and every
  window agree, or fail after a timeout with what they last saw.
- **Parallel by default:** `--jobs` (half the cores) scenarios run at once, longest
  first (by step count). A run is CPU-bound (three windows a job), so more jobs
  than that bring timing flakes, not speed. Run `all` against a checkout nobody is
  editing: vite's hot reload in mid-run fails scenarios at random.
- `CPU_THROTTLE=8 node harness/e2e/run.mjs …` slows each window's main thread
  8x (Chrome's CPU throttling), as on a busy machine: timing flakes that only
  show under load reproduce this way.
- `node harness/e2e/build-fixture.mjs [gathering-3p|curtain-call-3p|gathering-athena-3p]` rebuilds a
  fixture from scratch (fixed decks from `fixtures/decks`, first choice
  everywhere) when a backend change stops the old export importing.
  `curtain-call-3p` is The Path to Carcosa's first scenario, Curtain Call, at
  Roland's first turn; `gathering-athena-3p` is The Gathering with Boon of Athena.

- `VUE_PERF=1 node harness/e2e/run.mjs …` turns on `src/devRenderProfile.ts` in
  every window (dev server only): each step writes `perf-<n>.json` with every
  component's render/patch count and time per seat and what triggered each
  re-render. By hand: `localStorage.vuePerf = '1'`, reload, then Chrome's
  Performance panel shows Vue's Timings track.
- `PERF_TRACE=<file>` (add `PERF_INVALIDATION=1` for which node and change caused each style recalc) records a Chrome timeline trace of the first seat's window
  over the whole run (open it in DevTools' Performance panel).

**What every step checks:** at most one focus screen per window, no console
errors or page errors, and nothing a finger can't reach (`table.mjs`
`readLayout`): the page scrolling sideways, a focus screen's button off the
screen with nothing to scroll it in, or fully under another element even once
it is scrolled into view (below the fold is fine if a scroll brings it out). The
report's "Layout warnings" lists, without failing, targets under 24 CSS px on a
touch device (WCAG 2.5.8) and board targets fully covered while no focus screen
is open.

**Devices** (`--device`, `devices.mjs`): `desktop` 1600×900 mouse (default);
touch: `phone` 390×844, `phoneSmall` 360×640, `fold` 700×840, `foldWide`
1000×840. A phone held sideways is not supported and has no device. `both` is desktop + phone, `all`
every one.

**Reload reproduction** (`c.reloadSame(seat)`): reloads one window and checks
it shows what it showed before (AGENTS.md: the same backend state gives the
same screen). Both sides are read once playback is over and two reads a second
apart agree: focus screens and their buttons, what the seat can click (the
`--can-interact` hook), turn indicator, busy tabs, threat ring, test stamp, the
board's text (HUD, top bar, locations, player area, phases) and the log tail.
Peer hover is outside what is read. `{ transient: ['cardReveal'] }` leaves out
a focus screen that presents an event rather than a question: the drawer's
reveal is a GameCard message, so a reload drops it like playback, and the step
checks the log tail names the card instead.

**Product bugs** (`c.flag(message)`): a bug a scenario found but this branch
does not fix is flagged rather than thrown: it is listed in the report and
fails the scenario, while the later steps still run. `c.flagErrors(/pattern/, message)` does the same for
console errors a known bug raises, so they don't fail the step's own checks. **What the recorder checks:** each window is sampled
every 200 ms in the page; a turn indicator / busy-tab state that comes back
within 1 s of being replaced is reported as the screen going back to an older
state.

**Screen hooks** (`table.mjs`): focus screens are `FocusStage` (`.fs`) plus a
class per screen, the target prompt bar and the reaction stack; the turn
indicator's portrait; `.tab-busy` inside the tab with `data-player-id`;
`.engaged-enemy-thumb--attacking`; the reveal's `.crf-continue-btn`; the skill
test's result stamp. Moves use `data-dock-category`, `data-engaged-enemy-id`
and component classes. Option tiles are picked by their Korean title, since the
run sets the UI language to Korean.

**Files**
```
harness/e2e/
├── run.mjs               # the runner: import, setup, open seats, steps, report
├── scenarios/            # one file per flow: fixture, setup(), steps[]
├── steps.mjs             # what scenarios share: screen checks, damage, reveals, commits
├── fixture.mjs           # build a fixture / import one into three seats
├── build-fixture.mjs     # rebuild a fixture (gathering-3p, curtain-call-3p)
├── engine.mjs            # API reads and the debug messages
├── table.mjs             # Playwright: three contexts, screen reader, recorder
├── recorder.mjs          # the "went back to an older state" check
├── seats.mjs             # the three harness users
└── vite.config.mjs       # serve a checkout with its own dependency cache
```

## Question corpus triage

Captured game states (one PublicGame JSON per file) go through the real
decoder and ActionHub interpreter; each seat's question gets a signature, and
decode failures, dropped choices, ability fallbacks and dock choices hidden
under the skill test modal are reported (exit 1 on any problem).

```bash
# states a player actually saw, rebuilt from a game export's undo patches
(cd ../backend && stack exec -- arkham-api --ux-tool dump-dir export.json /tmp/corpus/bug-123)
node harness/corpus/triage.mjs /tmp/corpus/bug-123 --index /tmp/corpus/index.json
```

`--index` keeps the signatures seen so far; only `NEW` ones need a look in the
dev HUD gallery.

Two more sources feed the same triage:

```bash
# every question shape the spec suite reaches
(cd ../backend/arkham-api && ARKHAM_QUESTION_DUMP=/tmp/corpus/specs stack test --fast)

# random play: seed games over HTTP (decks need the database), then walk headlessly
HARNESS_API_BASE=http://127.0.0.1:8080/api/v1 node harness/corpus/seed.mjs /tmp/seeds 01104 02041
HARNESS_API_BASE=http://127.0.0.1:8080/api/v1 node harness/corpus/seed.mjs /tmp/seeds --players 2 01104
harness/corpus/walk.sh /tmp/seeds /tmp/corpus/walks 400 4   # 400 answers x 4 rng seeds per seed game

node harness/corpus/triage.mjs /tmp/corpus/specs /tmp/corpus/walks/* --index /tmp/corpus/index.json --view
```

A walk that throws leaves `crash-K.json` (the state before the answer that
threw) and the answer in its `walk.log`. `--view` copies one example per new
signature to `harness/corpus/view/`; open any game with `?hudCorpus` to page
through them on a real board. Spec states are synthetic games that never
started a scenario, so they check decoding and routing, not layout.

Keys the backend sends that no frontend decoder reads (and declared keys never
sent), over the same corpus dirs: `node harness/scripts/decoder-field-audit.mjs /tmp/corpus/walks/* > audit.md`

Fight-preview API (`POST /arkham/games/:id/preview`) against the real engine, on
fresh games with debug-placed weapons and enemies (each real answer is undone):
`node harness/scripts/fight-preview-check.mjs /tmp/fight-preview [--windows 6] [--groups knife45,bar]`
