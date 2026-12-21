#!/usr/bin/env bash
#
# Builds this fork from this checkout and runs it with Docker.
#
# Usage: selfhost/install.sh [options]
#   --check           report what is missing and change nothing
#   --yes, -y         never ask (also the case when there is no terminal)
#   --images <set>    card images to download: en (default, ~2.8 GB), none, cards (card faces
#                     only), en+es, en+fr, en+ita, en+zh or all
#   --port <n>        port to serve on (default 3000; kept in .env)
#   --help, -h        this text
#
# Every step is safe to repeat: run it again after a failure or an interruption and it
# carries on from what is already done. The first build is long, so under a command time
# limit run it in the background and follow its output.
#
# Output: one "==> " line per step; the last line is "READY <url>" when the site answers.
# Exit codes: 0 done, 1 a step failed, 2 bad arguments, 3 something is missing or in the
# way (nothing was built).
#
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

NODE_IMAGE=node:24.7.0-alpine   # the Dockerfile's frontend stage
COMPOSE_FILES=docker-compose.yml:selfhost/compose.yml

step() { printf '==> %s\n' "$*"; }
warn() { printf 'WARN: %s\n' "$*" >&2; }
fail() { printf 'ERROR: %s\n' "$2" >&2; exit "$1"; }

CHECK=0 ASK=1 IMAGES='' PORT=''
[ -t 0 ] && [ -t 1 ] || ASK=0

while [ $# -gt 0 ]; do
  case $1 in
    --check) CHECK=1 ;;
    --yes | -y) ASK=0 ;;
    --images) IMAGES=${2:-}; [ -n "$IMAGES" ] || fail 2 "--images needs a value"; shift ;;
    --port) PORT=${2:-}; [ -n "$PORT" ] || fail 2 "--port needs a value"; shift ;;
    --help | -h) sed -n '3,/^set -/p' "selfhost/install.sh" | sed 's/^# \{0,1\}//; $d'; exit 0 ;;
    *) fail 2 "unknown option: $1 (try --help)" ;;
  esac
  shift
done

case $IMAGES in
  '' | none | cards | en | en+es | en+fr | en+ita | en+zh | all) ;;
  *) fail 2 "unknown image set: $IMAGES (en, none, cards, en+es, en+fr, en+ita, en+zh, all)" ;;
esac
case $PORT in
  *[!0-9]*) fail 2 "--port needs a number: $PORT" ;;
esac

env_value() { [ ! -f .env ] || sed -n "s/^$1=//p" .env | tail -1; }
put_env() { # KEY VALUE: set one key, leave the rest of .env as it is
  local rest=''
  [ ! -f .env ] || rest=$(grep -v "^$1=" .env || true)
  (umask 077; printf '%s%s=%s\n' "${rest:+$rest$'\n'}" "$1" "$2" > .env.tmp)
  mv .env.tmp .env
}
random_hex() { od -An -tx1 -N32 /dev/urandom | tr -d ' \n'; }

# ---------------------------------------------------------------- what it needs

step "Checking what the build needs"
MISSING=0
missing() { printf 'MISSING: %s\n' "$*" >&2; MISSING=1; }

command -v curl >/dev/null 2>&1 || missing "curl"
if ! command -v docker >/dev/null 2>&1; then
  missing "Docker -- https://docs.docker.com/get-docker/"
elif ! MEMORY=$(docker info --format '{{.MemTotal}}' 2>/dev/null); then
  missing "a running Docker daemon that this user may use"
else
  # compose.yml's !override and !reset need 2.24.4
  COMPOSE_VERSION=$(docker compose version --short 2>/dev/null || echo 0)
  COMPOSE_VERSION=${COMPOSE_VERSION#v}
  IFS=.- read -r major minor patch _ <<<"$COMPOSE_VERSION.0.0"
  if [ $((major * 1000000 + minor * 1000 + ${patch%%[!0-9]*})) -lt 2024004 ]; then
    missing "Docker Compose 2.24.4 or newer (found: $COMPOSE_VERSION)"
  fi
  docker buildx version >/dev/null 2>&1 || missing "Docker buildx -- https://docs.docker.com/build/install-buildx/"
  if [ "$MEMORY" -lt 15000000000 ]; then
    warn "Docker has $((MEMORY / 1000000000)) GB of memory; the backend build is only known to work with 16 GB"
  fi
fi

# Another setup's .env (ko/macmini's, for one) is not ours to repoint.
CURRENT_FILES=$(env_value COMPOSE_FILE)
if [ -n "$CURRENT_FILES" ] && [ "$CURRENT_FILES" != "$COMPOSE_FILES" ]; then
  missing "a checkout of its own -- .env here already runs COMPOSE_FILE=$CURRENT_FILES"
fi

SERVE_PORT=${PORT:-$(env_value WEB_PORT)}
SERVE_PORT=${SERVE_PORT:-3000}
if [ "$MISSING" = 0 ] && (exec 3<>"/dev/tcp/127.0.0.1/$SERVE_PORT") 2>/dev/null; then
  # In use is fine when it is this checkout's own site, about to be replaced.
  if [ -z "$CURRENT_FILES" ] || [[ $(docker compose port web 3000 2>/dev/null) != *":$SERVE_PORT" ]]; then
    missing "a free port: $SERVE_PORT is in use (choose another with --port)"
  fi
fi

[ "$MISSING" = 0 ] || exit 3
if [ "$CHECK" = 1 ]; then
  step "Nothing is missing"
  exit 0
fi

if [ -z "$IMAGES" ]; then
  IMAGES=en
  if [ "$ASK" = 1 ]; then
    read -r -p "Download the card images (~2.8 GB)? Without them cards have no art. [Y/n] " answer
    case $answer in [Nn]*) IMAGES=none ;; esac
  fi
fi

# --------------------------------------------------------------------- settings

step "Settings: .env and config/postgres_password.txt (existing values are kept)"
mkdir -p config
if [ ! -s config/postgres_password.txt ]; then
  random_hex > config/postgres_password.txt
  chmod 644 config/postgres_password.txt   # read by the containers' own users
fi
[ -n "$(env_value JWT_SECRET)" ] || put_env JWT_SECRET "$(random_hex)"
[ -n "$CURRENT_FILES" ] || put_env COMPOSE_FILE "$COMPOSE_FILES"
[ -z "$PORT" ] || put_env WEB_PORT "$PORT"

# ------------------------------------------------------------------------ build

step "Korean card corrections (frontend/translation-overrides/ko.json)"
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD":/repo -w /repo "$NODE_IMAGE" node selfhost/apply-ko.cjs ||
  fail 1 "the Korean card corrections were not applied"

step "Building the site (the first time compiles the whole backend)"
docker compose build web </dev/null || fail 1 "the build failed (output above)"

# The app saves custom card art and report images here as uid 1000. Docker Desktop and
# colima map owners themselves; on Linux the folders must belong to it.
mkdir -p frontend/public/img/custom frontend/public/img/reports
if [ "$(uname)" = Linux ]; then
  docker run --rm -v "$PWD/frontend/public/img":/img "$NODE_IMAGE" chown 1000:1000 /img/custom /img/reports ||
    fail 1 "could not hand the custom art folders to the app"
fi

# -------------------------------------------------------------------------- run

step "Starting"
docker compose up -d </dev/null || fail 1 "the containers did not start"

URL=http://localhost:$SERVE_PORT
tries=0
until curl -fsS -o /dev/null "$URL/api/v1/site-settings" 2>/dev/null; do
  tries=$((tries + 1))
  if [ "$tries" -ge 90 ]; then
    docker compose logs --tail 40 web migrate >&2 || true
    fail 1 "$URL does not answer after three minutes (logs above)"
  fi
  sleep 2
done

if [ "$IMAGES" != none ]; then
  step "Card images: $IMAGES (the site is already up at $URL)"
  docker compose run --rm -T fetch-images "$IMAGES" </dev/null ||
    fail 1 "some images did not download; the site is up at $URL, run this again to fetch the rest"
fi

echo "READY $URL"
