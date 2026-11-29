#!/usr/bin/env bash
# Public smoke test of both hosts through CloudFront.
set -euo pipefail
check() { # url expected-substring
  body=$(curl -fsS --retry 3 --retry-all-errors --max-time 15 "$1")
  grep -q -- "$2" <<<"$body" || { echo "FAIL $1: missing '$2'"; exit 1; }
  echo "ok   $1"
}
check https://amaslakov.xyz/ "amaslakov.xyz"
check https://amaslakov.xyz/essays "essays"
check https://amaslakov.xyz/feed.xml "<rss"
check https://world.amaslakov.xyz/ 'src="app.js"'
check https://world.amaslakov.xyz/content/characters.json '"id"'
