#!/usr/bin/env bash
# Launch Chrome for CDP scraping (no automation flags — Akamai-safe).
PORT="${CDP_PORT:-9222}"
PROFILE="${CHROME_PROFILE_DIR:-/tmp/godaddy-chrome}"

/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port="$PORT" \
  "--remote-allow-origins=*" \
  --user-data-dir="$PROFILE" \
  --no-first-run \
  --no-default-browser-check \
  about:blank &

echo "Chrome started on port $PORT (profile: $PROFILE)"
echo "Run: bun run start"
