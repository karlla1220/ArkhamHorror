#!/usr/bin/env bash
# Serving side: bring the local checkout up to the fork's main and rebuild
# frontend/dist from it. main is what gets served: frontend fixes are merged
# into it, and so are the translations (translation-overrides/ko.json + the
# cards_ko.json generated from it, locales/ko/**) -- merged there on the
# translation side, never by this script. It only fast-forwards; a local main
# that has diverged from origin stops it.
#
# The committed public/cards_ko.json is used as is (--skip-import), so this
# needs no arkhamdb-json-data checkout. The running `web` container mounts
# frontend/dist: a refresh in the browser shows the new build.
#
# Usage: ko/update.sh [BRANCH] [--force]
#   BRANCH   branch on origin to serve (default: main), e.g. a translation
#            branch to try before it is merged; checked out locally under the
#            same name
#   --force  rebuild even when nothing new came in
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
BRANCH=main
FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    -*) echo "unknown option: $arg" >&2; exit 2 ;;
    *) BRANCH="$arg" ;;
  esac
done
cd "$REPO"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "local changes in tracked files; commit or discard them first:" >&2
  git status -s --untracked-files=no >&2
  exit 1
fi

git fetch origin
if ! git rev-parse -q --verify "refs/remotes/origin/$BRANCH" >/dev/null; then
  echo "origin/$BRANCH does not exist yet (nothing pushed); nothing to update" >&2
  exit 1
fi

before="$(git rev-parse HEAD)"
if [ "$(git branch --show-current)" != "$BRANCH" ]; then
  if git rev-parse -q --verify "refs/heads/$BRANCH" >/dev/null; then
    git checkout "$BRANCH"
  else
    git checkout -b "$BRANCH" "origin/$BRANCH"
  fi
fi
git branch --set-upstream-to="origin/$BRANCH" "$BRANCH" >/dev/null

git merge --ff-only "origin/$BRANCH"
if [ "$before" = "$(git rev-parse HEAD)" ]; then
  echo "already at origin/$BRANCH ($(git log -1 --format='%h %s'))"
  [ "$FORCE" = 1 ] || { echo "no rebuild (pass --force to rebuild anyway)"; exit 0; }
else
  git --no-pager log --oneline "$before..HEAD"
fi

"$REPO/ko/build-frontend.sh" --skip-import
