#!/usr/bin/env bash
# Start the PinyinDocs server and a public ngrok address for it. Press Ctrl+C to stop both.
# Optional: NGROK_DOMAIN=<your-name>.ngrok-free.app ./ngrok.sh uses your free fixed address.
cd "$(dirname "$0")"

PORT=8787

# Colors only when the output is a terminal.
if [ -t 1 ]; then B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; N=$'\033[0m'; else B=; G=; Y=; R=; N=; fi

step() { echo; echo "${B}[$1/3] $2${N}"; echo "      $3"; }
ok()   { echo "      ${G}Done.${N}"; }
fail() { echo "      ${R}Failed: $1${N}"; echo "      Copy this window's text and send it to Claude."; exit 1; }

NGROK_PID=
NGROK_LOG=$(mktemp -t pinyindocs-ngrok)

cleanup() {
  echo
  echo "${B}Stopping.${N} The public address is going offline."
  [ -n "$NGROK_PID" ] && kill "$NGROK_PID" >/dev/null 2>&1
  rm -f "$NGROK_LOG"
  echo "      ${G}All stopped. You can close this window.${N}"
}
trap cleanup EXIT

echo "${B}=============================================${N}"
echo "${B}  PinyinDocs: start the site with ngrok${N}"
echo "${B}=============================================${N}"
echo
echo "  Any phone  <--- ngrok (public internet) --->  This Mac"
echo "                                                runs the site"
echo
echo "  ${Y}The ngrok address is public. Anyone with the link can open the site${N}"
echo "  ${Y}and use the daily limit for example sentences. Share it with care.${N}"
echo
echo "This script does 3 steps. Stop it any time with Ctrl+C."

step 1 "Check ngrok" "ngrok must be installed and connected to your ngrok account."
command -v ngrok >/dev/null || fail "ngrok is not installed. In Terminal, run: brew install ngrok"
if ! ngrok config check >/dev/null 2>&1; then
  fail "ngrok has no account token. Sign in at https://dashboard.ngrok.com, copy your authtoken, and run: ngrok config add-authtoken <token>"
fi
ok

step 2 "Make the public address" "ngrok gives the site an https:// address."
if [ -n "$NGROK_DOMAIN" ]; then
  ngrok http "$PORT" --url "https://$NGROK_DOMAIN" --log stdout >"$NGROK_LOG" 2>&1 &
else
  ngrok http "$PORT" --log stdout >"$NGROK_LOG" 2>&1 &
fi
NGROK_PID=$!

# ngrok reports its address on its local API (port 4040). Wait until it answers.
ADDRESS=
for _ in $(seq 1 20); do
  kill -0 "$NGROK_PID" 2>/dev/null || { tail -n 5 "$NGROK_LOG"; fail "ngrok stopped. See the lines above."; }
  ADDRESS=$(curl -s http://127.0.0.1:4040/api/tunnels | grep -Eo '"public_url":"https://[^"]+' | head -n 1 | cut -d'"' -f4)
  [ -n "$ADDRESS" ] && break
  sleep 1
done
[ -n "$ADDRESS" ] || { tail -n 5 "$NGROK_LOG"; fail "ngrok did not give an address after 20 seconds."; }
ok

step 3 "Start the site" "The site runs in this window. Keep this window open while you use the site."
echo
echo "  ${B}On this Mac:${N}     http://localhost:$PORT"
echo "  ${B}On any phone:${N}    $ADDRESS"
echo "                   (The first visit shows an ngrok warning page. Tap 'Visit Site'.)"
echo
echo "  ${Y}To stop: press Ctrl+C in this window.${N}"
echo "---------------------------------------------"
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "  The site already runs on port $PORT (for example from start.sh). ngrok uses it."
  wait "$NGROK_PID"
else
  echo "  (The line 'no GEMINI_API_KEY' below is normal. Example sentences are off.)"
  npm start
fi
