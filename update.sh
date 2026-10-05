#!/usr/bin/env bash
set -e
git checkout main
git pull
npm install
npm run build
echo "Done. Run: npm start"
