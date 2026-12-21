#!/bin/sh
# One heavy job on this machine at a time (the test suite, a build, a dev server),
# across every checkout of this repo, so the Opus lane and the Sonnet lane take turns.
# 8 GB and 4 cores: two at once swaps it. The suite took 155 s alone, 760 s contended,
# and once 55 min of nothing but timeouts (CONTEXT.md §Traps (This machine)).
#
#   checks/slot.sh npm test -- --maxWorkers=2
#   checks/slot.sh npm run build
#   checks/slot.sh status            # who holds it, or "free"
#
# The lock is a directory inside the shared git dir, so every worktree sees the same
# one and it is never committed; mkdir is atomic, so only one caller gets it. A holder
# that died without releasing is found by its pid and the lock is taken over. Tested
# by checks/slot-test.sh.
set -u

LOCK=${SLOT_LOCK:-"$(cd "$(git rev-parse --git-common-dir)" && pwd -P)/heavy-slot"}
POLL=${SLOT_POLL:-10}

holder() { cat "$LOCK/owner" 2>/dev/null; }

if [ "${1:-}" = status ]; then
  if [ -d "$LOCK" ]; then echo "held:"; holder; else echo free; fi
  exit 0
fi
[ $# -gt 0 ] || { echo "usage: checks/slot.sh <command...> | status" >&2; exit 2; }

age() { echo $(( $(date +%s) - $(stat -f %m "$1" 2>/dev/null || date +%s) )); }

# True when the lock is left by a holder that is gone: its pid is dead, or it has had no
# owner file for a minute (it died between mkdir and the write below, and nothing else
# would ever clear it). A lock that does not exist is not stale.
stale() {
  pid=$(holder | sed -n 's/^pid=//p')
  if [ -n "$pid" ]; then ! kill -0 "$pid" 2>/dev/null; return; fi
  [ -d "$LOCK" ] && [ "$(age "$LOCK")" -gt 60 ]
}

waited=0
until mkdir "$LOCK" 2>/dev/null; do
  # Taking over is serialised and re-checked. Two waiters that both read the dead pid would
  # otherwise both rm -rf, and the second rm would delete the first one's new, live lock
  # (whole-branch review M4; checks/slot-test.sh case 6). The takeover lock is held for
  # milliseconds, so one older than a minute was left by a waiter that died inside it.
  if stale; then
    if mkdir "$LOCK.takeover" 2>/dev/null; then
      if stale; then echo "[slot] the holder is gone, taking over" >&2; rm -rf "$LOCK"; fi
      rmdir "$LOCK.takeover"; continue
    fi
    [ "$(age "$LOCK.takeover")" -gt 60 ] && rmdir "$LOCK.takeover" 2>/dev/null
  fi
  [ $((waited % 60)) -eq 0 ] && echo "[slot] waiting, held by: $(holder | tr '\n' ' ')" >&2
  sleep "$POLL"; waited=$((waited + POLL))
done

printf 'pid=%s\nwhere=%s\nwhat=%s\nsince=%s\n' "$$" "$(pwd -P)" "$*" "$(date '+%Y-%m-%d %H:%M:%S')" > "$LOCK/owner"

child=
trap 'rm -rf "$LOCK"' EXIT
trap '[ -n "$child" ] && kill -TERM "$child" 2>/dev/null; exit 143' TERM INT HUP
"$@" &
child=$!
wait "$child"
