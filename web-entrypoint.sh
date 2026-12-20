#!/bin/sh
set -e

# Images come from this server unless ASSET_HOST names another host.
if [ -z "${ASSET_HOST:-}" ] && [ -z "$(ls -A /opt/arkham/src/frontend/dist/img/arkham/cards 2>/dev/null)" ]; then
  echo "No card images in frontend/public/img: cards will show without art until you fetch them." >&2
fi
export ASSET_HOST="${ASSET_HOST:-}"

# If the app already got a full DATABASE_URL, leave it alone.
if [ -z "${DATABASE_URL}" ]; then
  # Prefer env-injected password first, then Docker secret file.
  if [ -n "${PGPASSWORD}" ]; then
    DB_PASSWORD="${PGPASSWORD}"
  elif [ -n "${POSTGRES_PASSWORD}" ]; then
    DB_PASSWORD="${POSTGRES_PASSWORD}"
  elif [ -f /run/secrets/postgres_password ]; then
    DB_PASSWORD=$(tr -d '\n\r' < /run/secrets/postgres_password)
  else
    echo "No database password found. Set DATABASE_URL, PGPASSWORD, POSTGRES_PASSWORD, or mount /run/secrets/postgres_password." >&2
    exit 1
  fi

  export PGUSER="${PGUSER:-arkham_pg_user}"
  export PGHOST="${PGHOST:-db}"
  export PGPORT="${PGPORT:-5432}"
  export PGDATABASE="${PGDATABASE:-arkham-horror-backend}"
  export PGPASSWORD="${DB_PASSWORD}"

  export DATABASE_URL="postgres://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${PGDATABASE}"

  unset DB_PASSWORD
fi

exec "$@"
