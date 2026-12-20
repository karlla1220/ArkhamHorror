# Arkham Horror LCG: a redesigned table

**English** · [한국어](./README.ko.md)

An unofficial fork of halogenandtoast's web version of *Arkham Horror: The Card
Game*. The rules engine and the cards are the original author's work; this fork
mainly redesigns the screen you play on, and corrects the Korean translation.

This repository is no longer updated (December 2026). You can still build it and
play it on your own machine, as described below.

![The game board on a PC](./docs/img/fork-desktop.jpg)

<img src="./docs/img/fork-phone.jpg" alt="Choosing how to fight an enemy, on a phone" width="300">

## What is different

* A new game board and new choice screens, with the same layout rules on a PC and
  a phone. Press a card, an enemy or a place to see what you can do with it.
* Fights are played out: attacks, hits and defeats have their own scenes and sounds.
* Pick the enemy first, then the weapon.
* Upgrade decks inside the app, with the experience cost worked out for you.
* Mute a card whose trigger you are tired of being asked about.
* See what the other players are pointing at.
* Korean card text with 3,972 cards corrected or newly translated
  ([`ko.json`](./frontend/translation-overrides/ko.json)).

Deck-upgrade advice from an AI model and spoken narration are optional and need
your own API keys or speech server: see [`ko/tts-and-ai.md`](./ko/tts-and-ai.md)
(in Korean).

The campaigns, scenarios and homebrew content are the original's: see
[its README](./docs/README.upstream.md#finished-content).

<a id="i-just-want-to-try-this-out-on-my-computer"></a>

## Run it with Docker

You need:

* Docker with Compose 2.24.4 or newer and buildx (Docker Desktop has both)
* about 16 GB of memory for Docker. The whole Haskell backend is compiled on your
  machine, so the first build takes a long time
* plenty of free disk: about 0.5 GB for the source, 2.8 GB for the card images, and
  much more for the build itself (the setup this was tested on has a 120 GB Docker disk)

Then:

```
git clone --depth 1 https://github.com/karlla1220/ArkhamHorror.git
cd ArkhamHorror
./selfhost/install.sh
```

When it prints `READY`, open http://localhost:3000 and register an account. It is a
local account on your own server.

If anything fails, run the script again: it carries on from what is already done and
keeps your passwords and games. It has been tested on an Apple silicon Mac, not on an
x86-64 PC. On Windows, run it inside WSL, which is also untested.

| To | Run |
| --- | --- |
| use another port | `./selfhost/install.sh --port 8000` |
| stop, start | `docker compose stop`, `docker compose up -d` |
| remove it, keeping the games | `docker compose down` |
| remove it **and delete every game** | `docker compose down -v` |

Anyone who can reach the port can register, so think before opening it to the internet.

**Korean.** Choose Korean in the app's settings. The script applies `ko.json` before
every build, so if you edit that file, run the script again. Korean card *images* are
not included: the text is Korean, the card faces stay English.

### Letting an agent run it

The script never asks anything when it has no terminal, or with `--yes`.

```
./selfhost/install.sh --check                  # what is missing; changes nothing
./selfhost/install.sh --yes --images en        # or --images none
```

* Run it in the background: the first build outlasts most command time limits.
  An interrupted run can be repeated.
* Each step prints a line starting with `==> `. The last line is `READY <url>`.
* Exit codes: `0` done, `1` a step failed, `2` bad arguments, `3` something is missing
  or the port is taken (nothing was built).

`./selfhost/install.sh --help` lists every option.

## Local dev

To change the code, run the servers from the source tree instead of Docker:

```
./scripts/setup --check     # what is missing: GHC, Stack, Node, Postgres
./scripts/setup             # install it, create the database, build
./scripts/boot              # API on :3002, the game on http://localhost:8080
```

macOS needs a newer bash first (`brew install bash`). Card images are a separate
download: `./scripts/fetch-assets.sh en`, which needs the `aws` CLI. Everything else is in
[the original README](./docs/README.upstream.md#local-dev). The redesigned board lives in
`frontend/src/arkham/ux/`.

## Other documents

* [The original README](./docs/README.upstream.md): content, development, database, tests
* [Writing homebrew content](./docs/homebrew.md)
* [`ko/`](./ko/README.md): how this fork's own servers are run (in Korean)

The root `install.sh` and `upgrade.sh`, and `docs/install/`, belong to the original and
do not install this fork.

## Copyright Disclaimer

The information presented in this app about [Arkham Horror: The Card Game™][arkham], both textual and graphical, is © Fantasy Flight Games 2024. This app is a fan project and is not produced, endorsed, or supported by, or affiliated with Fantasy Flight Games.

All artwork and illustrations are the intellectual property of their respective creators. All Arkham Horror: The Card Game™ images and graphics are copyrighted by Fantasy Flight Games.

This repository contains no license file.

[arkham]: https://www.fantasyflightgames.com/en/products/arkham-horror-the-card-game/
