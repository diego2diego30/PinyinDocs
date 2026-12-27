#!/usr/bin/env bash
# Build the GitHub Pages version and push it to the public repository pinyindocs-site.
# Only built files go there. The source stays in this repository.
set -euo pipefail
cd "$(dirname "$0")"

SITE_REMOTE=${SITE_REMOTE:-https://github.com/diego2diego30/pinyindocs-site.git}

npm run build:pages -w web

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git init --quiet -b main "$WORK/site"
git -C "$WORK/site" remote add origin "$SITE_REMOTE"
# The first time, the repository is empty and has no branch main.
BRANCH=$(git ls-remote "$SITE_REMOTE" refs/heads/main)
if [ -n "$BRANCH" ]; then
  git -C "$WORK/site" fetch --quiet --depth 1 origin main
  git -C "$WORK/site" checkout --quiet -B main FETCH_HEAD
fi

# Replace all old files, but keep the git history.
find "$WORK/site" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R web/dist-pages/. "$WORK/site/"
touch "$WORK/site/.nojekyll"
cat > "$WORK/site/README.md" <<'TXT'
# PinyinDocs (GitHub Pages version)

Built files only. A script makes them, so do not edit them here.
Site: https://diego2diego30.github.io/pinyindocs-site/

Dictionary: CC-CEDICT (https://cc-cedict.org), CC BY-SA 4.0.
TXT

git -C "$WORK/site" add -A
if git -C "$WORK/site" diff --cached --quiet; then
  echo "No changes to publish."
  exit 0
fi
git -C "$WORK/site" commit --quiet -m "Publish PinyinDocs $(git rev-parse --short HEAD)"
git -C "$WORK/site" push --quiet origin HEAD:main
echo "Published. The site updates in some minutes."
