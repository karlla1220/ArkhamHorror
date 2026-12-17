#!/usr/bin/env bash
# Random-walk every seed export (harness/corpus/seed.mjs) with K rng seeds, in
# parallel, one dump dir per walk; then run triage.mjs over the results.
#
#   harness/corpus/walk.sh <seedsDir> <outDir> [answersPerWalk=400] [rngSeeds=4]
#
# ARKHAM_API overrides the arkham-api binary (default: stack's install root).
# JOBS overrides the parallelism (default: half the cores; each walk holds a game).
set -euo pipefail
seeds=$1 out=$2 n=${3:-400} k=${4:-4}
bin=${ARKHAM_API:-$(cd "$(dirname "$0")/../../../backend" && stack path --local-install-root)/bin/arkham-api}
jobs_max=${JOBS:-$(( $(getconf _NPROCESSORS_ONLN) / 2 ))}

walk() {
  local f=$1 s=$2 d
  d="$out/$(basename "$f" .json)-s$s"
  mkdir -p "$d"
  timeout 900 "$bin" --ux-tool random-walk "$f" --steps "$n" --seed "$s" --dump-dir "$d" > /dev/null 2> "$d/walk.log" || true
  echo "$(basename "$d"): $(grep -E '^random-walk|^HasCallStack' "$d/walk.log" | tail -1)"
}

# xargs -P, not `wait -n`: macOS ships bash 3.2, which has no `wait -n`.
export -f walk
export out n bin
for f in "$seeds"/*.json; do
  for s in $(seq 1 "$k"); do printf '%s\n%s\n' "$f" "$s"; done
done | xargs -n 2 -P "$jobs_max" bash -c 'walk "$0" "$1"'
