#!/usr/bin/env bash
# Random-walk every seed export (harness/corpus/seed.mjs) with K rng seeds, in
# parallel, one dump dir per walk; then run triage.mjs over the results.
#
#   harness/corpus/walk.sh <seedsDir> <outDir> [answersPerWalk=400] [rngSeeds=4]
#
# REPLAY overrides the arkham-replay binary (default: stack's install root).
# JOBS overrides the parallelism (default: half the cores; each walk holds a game).
set -euo pipefail
seeds=$1 out=$2 n=${3:-400} k=${4:-4}
replay=${REPLAY:-$(cd "$(dirname "$0")/../../../backend" && stack path --local-install-root)/bin/arkham-replay}
jobs_max=${JOBS:-$(( $(nproc) / 2 ))}

walk() {
  local f=$1 s=$2 d
  d="$out/$(basename "$f" .json)-s$s"
  mkdir -p "$d"
  timeout 900 "$replay" "$f" --random-walk "$n" --seed "$s" --dump-dir "$d" > /dev/null 2> "$d/walk.log" || true
  echo "$(basename "$d"): $(grep -E '^random-walk|^HasCallStack' "$d/walk.log" | tail -1)"
}

for f in "$seeds"/*.json; do
  for s in $(seq 1 "$k"); do
    walk "$f" "$s" &
    while [ "$(jobs -rp | wc -l)" -ge "$jobs_max" ]; do wait -n; done
  done
done
wait
