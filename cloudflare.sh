#!/usr/bin/env bash
# Start the PinyinDocs server and a public Cloudflare quick tunnel for it. Press Ctrl+C to stop both.
# A quick tunnel needs no Cloudflare account. The address is random and changes each time.
cd "$(dirname "$0")"

PORT=8787

# Colors only when the output is a terminal.
if [ -t 1 ]; then B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; N=$'\033[0m'; else B=; G=; Y=; R=; N=; fi

step() { echo; echo "${B}[$1/3] $2${N}"; echo "      $3"; }
ok()   { echo "      ${G}Done.${N}"; }
fail() { echo "      ${R}Failed: $1${N}"; echo "      Copy this window's text and send it to Claude."; exit 1; }

TUNNEL_PID=
TUNNEL_LOG=$(mktemp -t pinyindocs-cloudflared)

cleanup() {
  echo
  echo "${B}Stopping.${N} The public address is going offline."
  [ -n "$TUNNEL_PID" ] && kill "$TUNNEL_PID" >/dev/null 2>&1
  rm -f "$TUNNEL_LOG"
  echo "      ${G}All stopped. You can close this window.${N}"
}
trap cleanup EXIT

echo "${B}=============================================${N}"
echo "${B}  PinyinDocs: start the site with Cloudflare${N}"
echo "${B}=============================================${N}"
echo
echo "  Any phone  <--- Cloudflare (public internet) --->  This Mac"
echo "                                                     runs the site"
echo
echo "  ${Y}The address is public. Anyone with the link can open the site${N}"
echo "  ${Y}and use the daily limit for example sentences. Share it with care.${N}"
echo
echo "This script does 3 steps. Stop it any time with Ctrl+C."

step 1 "Check cloudflared" "cloudflared is the Cloudflare tunnel program."
command -v cloudflared >/dev/null || fail "cloudflared is not installed. In Terminal, run: brew install cloudflared"
# A quick tunnel does not start when a named-tunnel config file exists.
if [ -f "$HOME/.cloudflared/config.yml" ] || [ -f "$HOME/.cloudflared/config.yaml" ]; then
  fail "A file ~/.cloudflared/config.yml exists. A quick tunnel does not work with it. Rename it, then try again."
fi
ok

step 2 "Make the public address" "Cloudflare gives the site a random https:// address."
cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" >"$TUNNEL_LOG" 2>&1 &
TUNNEL_PID=$!

# cloudflared writes the address to its log. Wait until it shows.
ADDRESS=
for _ in $(seq 1 30); do
  kill -0 "$TUNNEL_PID" 2>/dev/null || { tail -n 5 "$TUNNEL_LOG"; fail "cloudflared stopped. See the lines above."; }
  ADDRESS=$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -n 1)
  [ -n "$ADDRESS" ] && break
  sleep 1
done
[ -n "$ADDRESS" ] || { tail -n 5 "$TUNNEL_LOG"; fail "cloudflared did not give an address after 30 seconds."; }
ok

step 3 "Start the site" "The site runs in this window. Keep this window open while you use the site."
echo
echo "  ${B}On this Mac:${N}     http://localhost:$PORT"
echo "  ${B}On any phone:${N}    $ADDRESS"
echo "                   (A new address can need up to a minute before it opens.)"
echo
echo "  ${Y}To stop: press Ctrl+C in this window.${N}"
echo "---------------------------------------------"
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "  The site already runs on port $PORT (for example from start.sh). The tunnel uses it."
  wait "$TUNNEL_PID"
else
  echo "  (The line 'no GEMINI_API_KEY' below is normal. Example sentences are off.)"
  npm start
fi
