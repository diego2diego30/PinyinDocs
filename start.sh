#!/usr/bin/env bash
# Start Tailscale and the PinyinDocs server. Press Ctrl+C to stop both.
cd "$(dirname "$0")"

# Colors only when the output is a terminal.
if [ -t 1 ]; then B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; N=$'\033[0m'; else B=; G=; Y=; R=; N=; fi

step() { echo; echo "${B}[$1/4] $2${N}"; echo "      $3"; }
ok()   { echo "      ${G}Done.${N}"; }
fail() { echo "      ${R}Failed: $1${N}"; echo "      Copy this window's text and send it to Claude."; exit 1; }

# The Tailscale service needs a few seconds to start. Wait until it answers.
wait_for_tailscale() {
  local i=0 out
  while [ "$i" -lt 30 ]; do
    out=$(tailscale status 2>&1)
    case "$out" in
      *"failed to connect to local"*|*"is Tailscale running"*|*"no such file"*) ;;
      *) return 0 ;;
    esac
    i=$((i + 1))
    [ $((i % 3)) -eq 1 ] && echo "      Waiting for Tailscale to start... ($i of 30 seconds)"
    sleep 1
  done
  return 1
}

cleanup() {
  echo
  echo "${B}Stopping.${N} The site is going offline."
  echo "      Closing the phone address..."
  tailscale serve --https=443 off >/dev/null 2>&1
  echo "      Turning Tailscale off..."
  sudo brew services stop tailscale >/dev/null
  echo "      ${G}All stopped. You can close this window.${N}"
}
trap cleanup EXIT

echo "${B}=============================================${N}"
echo "${B}  PinyinDocs: start the site for your phone${N}"
echo "${B}=============================================${N}"
echo
echo "  Your phone  <--- Tailscale (private link) --->  This Mac"
echo "                                                  runs the site"
echo
echo "This script does 4 steps. Stop it any time with Ctrl+C."

step 1 "Turn on Tailscale" "Tailscale is the private link between your phone and this Mac. Your Mac password may be needed."
# Homebrew does not allow "run" as root. "start" also makes Tailscale start at boot; "stop" at the end removes that.
sudo brew services start tailscale || fail "Tailscale did not start."
wait_for_tailscale || fail "Tailscale did not answer after 30 seconds. In Terminal, run: sudo brew services list"
ok

step 2 "Sign in to Tailscale" "If a web link shows below, open it and sign in. If not, you are already signed in."
sudo tailscale up || fail "Tailscale sign-in did not work."
ok

step 3 "Make the phone address" "This gives the site a safe https:// address that only your own devices can open. The first time, Tailscale shows a link: open it, turn on Serve (and HTTPS), and the script goes on."
wait_for_tailscale || fail "Tailscale stopped answering."
tailscale serve --bg 8787 || fail "The phone address was not made. HTTPS may be off for your Tailscale account."
ok
ADDRESS=$(tailscale serve status 2>/dev/null | grep -Eo 'https://[^ ]+' | head -n 1)

step 4 "Start the site" "The site runs in this window. Keep this window open while you use the site."
echo
echo "  ${B}On this Mac:${N}   http://localhost:8787"
echo "  ${B}On your phone:${N} ${ADDRESS:-run 'tailscale serve status' to see the address}"
echo "                 (Tailscale must be on, on the phone too.)"
echo
echo "  ${Y}To stop: press Ctrl+C in this window.${N}"
echo "  (The line 'no GEMINI_API_KEY' below is normal. Example sentences are off.)"
echo "---------------------------------------------"
npm start
