#!/usr/bin/env bash
#
# Arkham Horror LCG — one-shot installer
#
# Usage (no git required):
#   curl -fsSL https://raw.githubusercontent.com/karlla1220/ArkhamHorror/main/install.sh | bash
#
# Card art comes from this machine. To load it from upstream's server (their
# bandwidth) while no images are downloaded, run with ARKHAM_IMAGE_CDN=1:
#   curl -fsSL .../install.sh | ARKHAM_IMAGE_CDN=1 bash
#
# What this does:
#   1. Creates an arkham-horror/ directory
#   2. Downloads docker-compose.yml and setup.sql from upstream's server
#   3. Generates a random Postgres password
#   4. Optionally fetches all game images (~2.9 GB) via Docker
#   5. Starts the app with docker compose up -d
#
set -euo pipefail

# Upstream's files, as the image compose pulls is upstream's: the two must match.
REPO_RAW="https://assets.arkhamhorror.app/bootstrap/main"
IMAGE_CDN="${ARKHAM_IMAGE_CDN:-0}"
INSTALL_DIR="${ARKHAM_INSTALL_DIR:-arkham-horror}"

# ── Helpers ──────────────────────────────────────────────────────────────────

info()    { printf '\033[0;32m==> %s\033[0m\n' "$*"; }
warn()    { printf '\033[0;33mWARN: %s\033[0m\n' "$*" >&2; }
die()     { printf '\033[0;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

command -v docker >/dev/null 2>&1 || die "Docker is not installed. Get it from https://www.docker.com/"
docker info >/dev/null 2>&1      || die "Docker daemon is not running. Please start Docker and try again."

# Detect whether we are running interactively (e.g. piped from curl)
is_interactive() {
  [ -t 0 ] && [ -t 1 ]
}

# ── Setup directory ───────────────────────────────────────────────────────────

info "Creating install directory: $INSTALL_DIR"
mkdir -p "$INSTALL_DIR/config" "$INSTALL_DIR/frontend/public/img"
cd "$INSTALL_DIR"

# ── Download required files ───────────────────────────────────────────────────

info "Downloading docker-compose.yml"
curl -fsSL "$REPO_RAW/docker-compose.yml" -o docker-compose.yml

# Upstream's image loads art from its CDN while no local image exists; an empty
# ASSET_HOST stops that. In an override file, as upgrade.sh rewrites the main one.
override=docker-compose.override.yml
override_mark="# Written by install.sh (ARKHAM_IMAGE_CDN)"
if [ -e "$override" ] && ! grep -qxF "$override_mark" "$override"; then
  warn "$override is your own: left as it is. Set ASSET_HOST for web there (empty: this machine's images only)."
elif [ "$IMAGE_CDN" = 1 ]; then
  rm -f "$override"
else
  printf '%s\nservices:\n  web:\n    environment:\n      ASSET_HOST: ""\n' "$override_mark" > "$override"
fi

info "Downloading setup.sql"
curl -fsSL "$REPO_RAW/setup.sql" -o setup.sql

info "Downloading fetch-assets.sh"
mkdir -p scripts
curl -fsSL "$REPO_RAW/scripts/fetch-assets.sh" -o scripts/fetch-assets.sh
chmod +x scripts/fetch-assets.sh

info "Downloading upgrade.sh"
curl -fsSL "$REPO_RAW/upgrade.sh" -o upgrade.sh
chmod +x upgrade.sh

info "Downloading migrations (for the migrate service)"
mkdir -p migrations/deploy
curl -fsSL "$REPO_RAW/migrate.sh" -o migrate.sh
curl -fsSL "$REPO_RAW/migrations/sqitch.plan" -o migrations/sqitch.plan
grep -vE '^[[:space:]]*(%|#|$)' migrations/sqitch.plan | awk '{print $1}' | while read -r m; do
  curl -fsSL "$REPO_RAW/migrations/deploy/$m.sql" -o "migrations/deploy/$m.sql"
done

# ── Generate Postgres password ────────────────────────────────────────────────

# A previous `docker compose up` with the secret missing leaves an empty
# DIRECTORY here (compose secrets are bind mounts; dockerd auto-creates the
# source as a dir), which would make the redirect below fail.
if [ -d config/postgres_password.txt ]; then
  rmdir config/postgres_password.txt 2>/dev/null \
    || die "config/postgres_password.txt is a directory — remove it and re-run."
  warn "config/postgres_password.txt existed as a directory (Docker created it) — removed."
fi

if [ ! -s config/postgres_password.txt ]; then
  info "Generating Postgres password"
  # Use openssl if available, otherwise fall back to /dev/urandom
  # Use hex to guarantee URL-safe characters (base64 produces +/= which break DATABASE_URL)
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32 > config/postgres_password.txt
  else
    head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > config/postgres_password.txt
    echo "" >> config/postgres_password.txt
  fi
  info "Password saved to config/postgres_password.txt"
else
  info "config/postgres_password.txt already exists, skipping"
fi

# ── Optionally fetch images ───────────────────────────────────────────────────

fetch_target=""
if [ "$IMAGE_CDN" = 1 ]; then
  no_images="Without a download, card images load from upstream's server."
else
  no_images="Without a download, cards show no art (ARKHAM_IMAGE_CDN=1 loads them from upstream's server)."
fi

if is_interactive; then
  echo ""
  echo "$no_images"
  echo ""
  echo "  en       English only (~1.3 GB)  ← recommended"
  echo "  en+fr    English + French"
  echo "  en+es    English + Spanish"
  echo "  en+ita   English + Italian"
  echo "  en+ko    English + Korean"
  echo "  en+zh    English + Chinese"
  echo "  all      Everything (~2.9 GB)"
  echo ""
  printf "Download images now? Enter a target above, or press Enter to skip: "
  read -r fetch_target </dev/tty
else
  warn "Non-interactive mode (curl | bash): skipping image download."
  warn "$no_images"
  warn "To fetch English images:"
  warn "  cd $INSTALL_DIR && docker compose --profile fetch-images run --rm fetch-images && docker compose restart web"
  warn "To fetch English + a language (e.g. French):"
  warn "  cd $INSTALL_DIR && docker compose --profile fetch-images run --rm fetch-images en+fr && docker compose restart web"
fi

if [ -n "$fetch_target" ]; then
  info "Fetching images: $fetch_target (this may take a while)..."
  docker compose --profile fetch-images run --rm fetch-images "$fetch_target"
fi

# ── Start the app ─────────────────────────────────────────────────────────────

info "Pulling latest images..."
docker compose pull

info "Starting Arkham Horror LCG..."
docker compose up -d

echo ""
echo "Installation complete!"
echo ""
echo "  App:     http://localhost:3000"
echo ""
echo "  Stop:    cd $INSTALL_DIR && docker compose down"
echo "  Restart: cd $INSTALL_DIR && docker compose restart web"
echo "  Upgrade: cd $INSTALL_DIR && ./upgrade.sh   # pulls images, runs migrations, re-syncs local images"
echo ""
if [ -z "$fetch_target" ]; then
  echo "$no_images"
  echo ""
  echo "To fetch them (English only, ~1.3 GB):"
  echo "  cd $INSTALL_DIR && docker compose --profile fetch-images run --rm fetch-images && docker compose restart web"
  echo ""
  echo "To include a language (e.g. French):"
  echo "  cd $INSTALL_DIR && docker compose --profile fetch-images run --rm fetch-images en+fr && docker compose restart web"
  echo ""
else
  echo "Run 'docker compose restart web' any time to pick up newly fetched images."
  echo ""
fi
