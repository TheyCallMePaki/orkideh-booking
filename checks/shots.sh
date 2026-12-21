#!/usr/bin/env bash
# IDEA 2 — before/after pictures of screens
#
#   ./checks/shots.sh before      # take shots, then make your change
#   ./checks/shots.sh after       # take them again
#   open .tmp/shots/              # look at both. With your eyes.
#
# Why: tests cannot see ugly. jsdom has no layout engine, so widths, overflow
# and anything visual are invisible to the suite BY CONSTRUCTION. In RelStatus
# five real defects shipped past a green suite and were caught only by looking —
# a neck that read as a bow tie, ears that read as headphones, figures that
# rendered naked because the fallback shapes were held together by their outlines.
#
# Uses the Chrome already on this Mac. No npm install, nothing downloaded.

set -uo pipefail
LABEL="${1:-}"
BASE="${2:-http://localhost:3000}"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

if [ -z "$LABEL" ]; then
  echo "usage: ./checks/shots.sh <label> [base-url]"
  echo "       ./checks/shots.sh before"
  echo "       ./checks/shots.sh after"
  exit 2
fi
if [ ! -x "$CHROME" ]; then
  echo "Chrome not found at: $CHROME"
  echo "Edit CHROME= in this script to point at your browser."
  exit 2
fi

# ---- edit this list per project -------------------------------------------
# Orkideh, 2026-09-10 (Task 7): the services and staff admin screens exist.
# These 404 in production until admin auth lands (Task 14) — this script is a
# local dev/CI tool that runs against a build with no such gate, so headless
# Chrome reaches them fine. Add the receptionist console (پنل منشی, Spec B)
# routes and the public booking screens (Spec A) here as they're built.
# Orkideh, 2026-09-21 (phase 2b): the public booking screens and the 404.
# `moshavere` is the dev database's one live service (HANDOFF.md §How to run).
ROUTES=( "/" "/nobat" "/nobat/moshavere" "/khadamat/moshavere" "/definitely-not-a-route" "/admin" "/admin/services" "/admin/staff" "/admin/hours" "/admin/concerns" )
# ---------------------------------------------------------------------------

# Phone first — that is where the layout actually breaks.
SIZES=( "390,1400:phone" "1280,1400:desktop" )

OUT=".tmp/shots/$LABEL"
mkdir -p "$OUT"

for route in "${ROUTES[@]}"; do
  name=$(printf '%s' "$route" | sed 's#^/##; s#/#_#g'); name=${name:-home}
  for size in "${SIZES[@]}"; do
    dims="${size%%:*}"; tag="${size##*:}"
    file="$OUT/${name}__${tag}.png"
    "$CHROME" --headless --disable-gpu --hide-scrollbars \
      --virtual-time-budget=4000 \
      --window-size="$dims" \
      --screenshot="$file" "$BASE$route" >/dev/null 2>&1
    if [ -s "$file" ]; then
      echo "  ✓ $route @ $tag"
    else
      echo "  ✗ $route @ $tag — no image produced"
    fi
  done
done

echo
echo "Saved to $OUT"
echo "Now: open .tmp/shots/ and look at before vs after side by side."
echo "A green test suite is not a second opinion on whether it looks right."
