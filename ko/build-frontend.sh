#!/usr/bin/env bash
# Builds frontend/dist with our Korean translations, the same way the image's
# `frontend` stage does (Dockerfile: node:24.7.0-alpine, npm ci, npm run build),
# but in a throwaway container so no Node install is needed in WSL.
#
#   1. import  translation-overrides/ko.json + arkhamdb-json-data (official ko)
#              -> public/cards_ko.json            (skip with --skip-import)
#   2. build   slim-cards writes public/cards/ (.json/.gz/.br), vite bundles
#              src/locales/** into assets, precompress adds .gz/.br -- all into
#              a staging dir (frontend/.dist-build), not dist/
#   3. publish rsync staging -> dist/ with --delay-updates (new files land
#              together at the end) and never touching dist/img
#
# Why staging: the running `web` container bind-mounts frontend/dist and, on
# top of it, the downloaded images at dist/img. Building straight into dist
# (vite empties it) deletes that mount point, which silently drops the image
# mount until the container restarts, and for the minute the build runs the
# old index.html names chunks that are gone -- browsers then cache those 404s
# under /assets/ as immutable. Publishing at the end avoids both.
#
# No restart needed afterwards; reload the browser.
#
# Usage: ko/build-frontend.sh [--skip-import]
# Env:   ARKHAMDB_JSON_DATA_DIR  card data checkout (default: ../arkhamdb-json-data
#                                next to this repo)
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DATA="${ARKHAMDB_JSON_DATA_DIR:-$(dirname "$REPO")/arkhamdb-json-data}"
NODE_IMAGE="${NODE_IMAGE:-node:24.7.0-alpine}"
NPM_CACHE="${NPM_CACHE:-$HOME/.cache/arkham-npm}"

IMPORT=1
for arg in "$@"; do
  case "$arg" in
    --skip-import) IMPORT=0 ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "unknown argument: $arg" >&2; exit 2 ;;
  esac
done

if [ "$IMPORT" = 1 ] && [ ! -d "$DATA/translations/ko" ]; then
  echo "arkhamdb-json-data not found at $DATA" >&2
  echo "  git clone https://github.com/Kamalisk/arkhamdb-json-data.git \"$DATA\"" >&2
  echo "  (or pass --skip-import to keep the committed public/cards_ko.json)" >&2
  exit 1
fi

mkdir -p "$NPM_CACHE"
[ "$IMPORT" = 1 ] && echo "card data: $DATA ($(git -C "$DATA" log -1 --format='%h %cd' --date=short 2>/dev/null || echo '?'))"

docker run --rm \
  --user "$(id -u):$(id -g)" \
  -e HOME=/tmp -e npm_config_cache=/npm-cache -e LC_ALL=C.UTF-8 \
  -e VITE_ASSET_HOST= -e VITE_AUTH_COOKIE_DOMAIN= -e VITE_ASSET_BASE= \
  -e IMPORT="$IMPORT" \
  -v "$NPM_CACHE":/npm-cache \
  -v "$REPO/frontend":/opt/arkham/src/frontend \
  -v "$DATA":/data:ro \
  -w /opt/arkham/src/frontend \
  "$NODE_IMAGE" sh -euc '
    # node_modules holds linux-musl binaries (sass-embedded); reinstall only
    # when the lockfile changed since the last install.
    if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
      npm ci --no-audit --no-fund
    fi
    if [ "$IMPORT" = 1 ]; then
      node scripts/import-card-translations.cjs --source /data --source-locale ko --output-lang ko
    fi
    # = npm run build (prebuild, build, postbuild), but into the staging dir
    node scripts/slim-cards.cjs
    npx vite build --outDir .dist-build --emptyOutDir
    node -e "const r = require(\"./scripts/precompress.cjs\").precompressDir(\".dist-build\"); console.log(\"precompress:\", r.files, \"files\")"
  '

STAGE="$REPO/frontend/.dist-build"
DIST="$REPO/frontend/dist"
mkdir -p "$DIST/img"
# /img is the image volume's mount point inside the container; .gitkeep is tracked
rsync -a --delete-after --delay-updates --exclude=/img/ --exclude=/.gitkeep "$STAGE/" "$DIST/"

echo
echo "published: $DIST"
ls -la "$DIST/cards/" | grep cards_ko || true
