#!/bin/sh
# `git worktree add` runs post-checkout with an all-zero previous HEAD; link the
# frontend assets then. Uses the main checkout's script, since the new
# worktree's branch may predate it.
[ "$1" = 0000000000000000000000000000000000000000 ] || exit 0
script="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)/scripts/link-worktree-assets.sh"
[ -x "$script" ] && "$script" || echo "post-checkout: asset linking skipped or failed" >&2
exit 0
