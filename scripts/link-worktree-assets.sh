#!/bin/sh
# Symlinks the main checkout's gitignored frontend assets (card images, thumbs,
# card data, homebrew art, .env.development.local) into this worktree, so its
# dev server shows images without fetching them again. Run from inside the
# worktree; the post-checkout hook (hooks-post-checkout.sh) runs it on
# `git worktree add`. Never overwrites: a path the worktree already has stays.
set -eu
# Hooks export GIT_DIR for the new worktree; drop it so `git -C` below reads main.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
dest=$(git rev-parse --show-toplevel)
src=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
[ "$src" = "$dest" ] && { echo "link-worktree-assets: this is the main checkout; nothing to link."; exit 0; }

n=0
for p in $(git -C "$src" ls-files -oi --exclude-standard --directory -- \
    frontend/public frontend/homebrew frontend-3ed/public frontend/.env.development.local |
    grep -v '\.DS_Store$'); do
  p=${p%/}
  if [ -e "$dest/$p" ] || [ -L "$dest/$p" ]; then continue; fi
  mkdir -p "$dest/$(dirname "$p")"
  ln -s "$src/$p" "$dest/$p"
  n=$((n + 1))
done
echo "link-worktree-assets: linked $n asset paths from $src"
