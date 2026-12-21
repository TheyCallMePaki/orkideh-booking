#!/bin/sh
# Proves checks/slot.sh: one holder at a time, exit codes pass through, a dead
# holder's lock is taken over, a killed holder releases and stops its job.
# ~10 s, no npm:  sh checks/slot-test.sh
set -u
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
export SLOT_LOCK="$tmp/lock" SLOT_POLL=1
fail=0
ok() { echo "ok   $1"; }
bad() { echo "FAIL $1"; fail=1; }
slot() { sh "$here/slot.sh" "$@"; }

# 1. free when nobody holds it
[ "$(slot status)" = free ] && ok "status free" || bad "status free"

# 2. a second job waits for the first
log="$tmp/order"
slot sh -c "echo A-start >> $log; sleep 3; echo A-end >> $log" &
a=$!
sleep 1
slot sh -c "echo B >> $log" 2>/dev/null
wait $a
order=$(tr '\n' ' ' < "$log" 2>/dev/null)
[ "$order" = "A-start A-end B " ] && ok "second job waited" || bad "second job waited: '$order'"

# 3. exit code passes through, lock released after
slot sh -c 'exit 3'; [ $? -eq 3 ] && ok "exit code passes through" || bad "exit code passes through"
[ "$(slot status)" = free ] && ok "released after job" || bad "released after job"

# 4. a dead holder's lock is taken over
sh -c 'exit 0' & dead=$!; wait $dead
mkdir "$SLOT_LOCK" && printf 'pid=%s\n' "$dead" > "$SLOT_LOCK/owner"
slot true 2>/dev/null && [ "$(slot status)" = free ] && ok "stale lock taken over" || bad "stale lock taken over"

# 5. a killed holder (preview_stop, Ctrl-C) releases the lock and stops its job
sh "$here/slot.sh" sleep 31 & h=$!   # not the slot() function: its $! is a subshell
sleep 1
kill -TERM $h; wait $h 2>/dev/null
sleep 1
[ "$(slot status)" = free ] && ok "killed holder released" || bad "killed holder released"
pgrep -f "sleep 31" >/dev/null && bad "job left running" || ok "job stopped with its holder"

# 6. two waiters on one dead holder: the second takeover must not delete the first one's live lock.
#    A slowed rm on the PATH makes the old race certain: both read the dead pid at once, the first
#    rm lands at 1 s and that waiter re-takes the lock; the second rm lands at 2 s, inside its job.
mkdir "$tmp/bin" "$tmp/six"
printf '#!/bin/sh\nif mkdir "%s/rm.1" 2>/dev/null; then sleep 1; elif mkdir "%s/rm.2" 2>/dev/null; then sleep 2; fi\nexec /bin/rm "$@"\n' "$tmp/six" "$tmp/six" > "$tmp/bin/rm"
chmod +x "$tmp/bin/rm"
sh -c 'exit 0' & dead=$!; wait $dead
mkdir "$SLOT_LOCK" && printf 'pid=%s\n' "$dead" > "$SLOT_LOCK/owner"
log6="$tmp/six/log"
PATH="$tmp/bin:$PATH" sh "$here/slot.sh" sh -c "echo s >> $log6; sleep 3; echo e >> $log6" 2>/dev/null & w1=$!
PATH="$tmp/bin:$PATH" sh "$here/slot.sh" sh -c "echo s >> $log6; sleep 3; echo e >> $log6" 2>/dev/null & w2=$!
wait $w1 $w2
runs=$(tr -d '\n' < "$log6" 2>/dev/null)
[ "$runs" = sese ] && ok "two waiters on a dead lock take turns" || bad "two waiters on a dead lock take turns: '$runs'"

/bin/rm -rf "$tmp"
exit $fail
