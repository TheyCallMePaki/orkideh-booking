#!/usr/bin/env bash
# IDEA 6 — does the site actually work?
#
# Three modes:
#   ./checks/smoke.sh                          # dev-server mode (default), localhost:3000
#   ./checks/smoke.sh https://…                 # dev-server mode against another base
#   ADMIN_GATE=closed ./checks/smoke.sh [url]    # a gated production build (no /admin)
#   ADMIN_GATE=auth ./checks/smoke.sh [url]      # an open production build (the login at /admin)
#
# Why: in RelStatus, /p/[id] — the main screen of the whole product — had never
# once rendered. Tests were green. Nothing noticed, because nothing ever asked
# the running app for a page and checked what came back.
#
# Add every screen that matters. A page that 500s here is a launch blocker.
#
# Default mode runs against `npm run dev` (Next's PHASE_DEVELOPMENT_SERVER),
# where Task 14's admin gate (next.config.ts's pageExtensions +
# src/lib/admin-gate.ts) ALLOWS the panel through, so /admin/* legitimately
# answer 200/307 below — it is still a gate, just one whose decision is
# "allow" in this environment.
#
# ADMIN_GATE=closed runs against a PRODUCTION build (npm run build && npm run
# start) instead, and asserts the opposite: the admin route files carry a
# .admin.tsx extension that next.config.ts leaves out of pageExtensions
# unless ADMIN_AUTH_READY=1 at build time, so in a gated build /admin is not
# a route at all — not rewritten, not proxied, just absent, and every
# /admin* request falls through to Next's ordinary not-found handling like
# any other unknown path. / stays untouched at 200. Use this after `npm run
# build && npm run start` to prove the gate is actually wired, not just
# unit-tested. `npm run check:actions` is the post-build companion check —
# it reads .next/server/server-reference-manifest.json to confirm no admin
# server action is wired to a non-admin page's worker (in a gated build the
# manifest has no admin actions at all, because /admin isn't a route to
# wire one to), which this script cannot see because it only ever looks at
# a running server's responses.
#
# ADMIN_GATE=auth runs against an OPEN production build — the default since
# phase 4b, because the committed .env.production sets ADMIN_AUTH_READY=1 —
# served by `npm run start` with an AUTH_SECRET, and SMOKE_ADMIN_TOKEN minted
# by checks/smoke-session.ts with the SAME secret. Logged out, /admin is the
# login and every page inside it answers like a path that never existed:
# same status and headers, the ordinary 404 page, none of the panel's words
# (not byte-identical, since Next renders a real route's 404 from its own
# tree). Logged in, the panel answers 200 with Cache-Control private,
# no-store. `ADMIN_AUTH_READY=0 npm run build` still makes the gated build
# that ADMIN_GATE=closed checks.

set -uo pipefail
BASE="${1:-http://localhost:3000}"
ADMIN_GATE="${ADMIN_GATE:-open}"

if [ "$ADMIN_GATE" != "open" ] && [ "$ADMIN_GATE" != "closed" ] && [ "$ADMIN_GATE" != "auth" ]; then
  echo "ADMIN_GATE must be 'open', 'closed' or 'auth', got '$ADMIN_GATE'" >&2
  exit 2
fi

FAILED=0

check() {  # check <path> <expected-status> [text-that-must-appear] [method]
  local path="$1" want="$2" needle="${3:-}" method="${4:-GET}"
  local body code
  body=$(curl -sS -X "$method" -w $'\n%{http_code}' --max-time 20 "$BASE$path" 2>&1) || {
    echo "  ✗ $method $path — could not connect"; FAILED=1; return; }
  code=$(printf '%s' "$body" | tail -1)
  body=$(printf '%s' "$body" | sed '$d')

  if [ "$code" != "$want" ]; then
    echo "  ✗ $method $path — got $code, wanted $want"; FAILED=1; return
  fi
  if [ -n "$needle" ] && ! printf '%s' "$body" | grep -qF "$needle"; then
    echo "  ✗ $method $path — $code but missing: $needle"; FAILED=1; return
  fi
  echo "  ✓ $method $path ($code)"
}

# Escape a literal string for use as a POSIX BRE search pattern (sed), so it
# can be substituted verbatim instead of being interpreted as a regex.
# Backslash must go first so later escapes aren't double-escaped.
sed_escape() {
  printf '%s' "$1" \
    | sed -e 's/\\/\\\\/g' -e 's/\./\\./g' -e 's/\*/\\*/g' \
          -e 's/\[/\\[/g' -e 's/\]/\\]/g' -e 's/\^/\\^/g' \
          -e 's/\$/\\$/g' -e 's/\//\\\//g'
}

# Normalise a response body before comparing it for equivalence:
#   - strip Next dev's per-response HMR/instant-navigation-testing hydration
#     id (self.__next_r="...") — it changes on every request regardless of
#     route, in dev mode only, and is not present in a production build.
#   - replace every occurrence of THIS response's own request path's last
#     segment (its slug, if any) with the literal <SLUG>.
# Why the slug: Next's RSC flight payload for a MATCHED dynamic-route page
# (e.g. /nobat/[slug]) echoes the request's own resolved [slug] param back
# into the response verbatim, because the page component actually ran
# before calling notFound() — the client already knows that string, it's
# the one it requested, so a *differing* slug there is not a leak; anything
# ELSE differing after this normalisation IS. A pair with no slug (e.g.
# /admin/services vs /definitely-not-a-route, neither a matched route) is
# unaffected unless that literal last-path-segment text happens to appear
# in the body for some other reason, which it does not for a generic
# not-found page.
normalise_body() {  # normalise_body <in-file> <own-last-path-segment> <out-file>
  local in="$1" slug="$2" out="$3" esc
  if [ -n "$slug" ]; then
    esc=$(sed_escape "$slug")
    sed -e "s/${esc}/<SLUG>/g" -e 's/self\.__next_r="[^"]*"/self.__next_r="<R>"/' "$in" > "$out"
  else
    sed -e 's/self\.__next_r="[^"]*"/self.__next_r="<R>"/' "$in" > "$out"
  fi
}

# Fingerprint check: a gated /admin path and a path that plain does not exist
# must be indistinguishable to a client that only ever sees the response —
# same status, same Content-Type, same Cache-Control, AND the same response
# body byte-for-byte modulo the normalisation above (round 1's rewrite
# design leaked a Cache-Control difference on an encoded path even though
# status/Content-Type matched — see task-14-report.md's round-1 section;
# round 2 removed the rewrite so there is nothing left to leak on headers,
# but a header match alone doesn't prove the bodies are identical, and a
# 404 page that renders something OTHER than the requested slug back into
# itself would leak exactly that way while still passing on headers).
# Extra args after the two paths are passed straight to both curl calls —
# e.g. `-H 'RSC: 1'` to compare the RSC-navigation response, not just a
# plain GET.
check_equivalent() {  # check_equivalent <gated-path> <unknown-path> [extra curl args...]
  local a="$1" b="$2"; shift 2
  local sa sb ta tb ca cb ha hb ba bb bodies_match slug_a slug_b
  ha=$(mktemp); hb=$(mktemp); ba=$(mktemp); bb=$(mktemp)
  sa=$(curl -sS -o "$ba" -w '%{http_code}' -D "$ha" --max-time 20 "$@" "$BASE$a") || {
    echo "  ✗ equivalence $a vs $b — could not connect to $a"; FAILED=1; rm -f "$ha" "$hb" "$ba" "$bb"; return; }
  sb=$(curl -sS -o "$bb" -w '%{http_code}' -D "$hb" --max-time 20 "$@" "$BASE$b") || {
    echo "  ✗ equivalence $a vs $b — could not connect to $b"; FAILED=1; rm -f "$ha" "$hb" "$ba" "$bb"; return; }
  ta=$(grep -i '^content-type:' "$ha" | tr -d '\r')
  tb=$(grep -i '^content-type:' "$hb" | tr -d '\r')
  ca=$(grep -i '^cache-control:' "$ha" | tr -d '\r')
  cb=$(grep -i '^cache-control:' "$hb" | tr -d '\r')

  slug_a="${a##*/}"
  slug_b="${b##*/}"
  normalise_body "$ba" "$slug_a" "$ba.norm"
  normalise_body "$bb" "$slug_b" "$bb.norm"
  bodies_match=1
  cmp -s "$ba.norm" "$bb.norm" || bodies_match=0

  if [ "$sa" != "$sb" ] || [ "$ta" != "$tb" ] || [ "$ca" != "$cb" ] || [ "$bodies_match" -ne 1 ]; then
    echo "  ✗ $a vs $b — not equivalent: status $sa/$sb, content-type '$ta'/'$tb', cache-control '$ca'/'$cb', body-match(normalised) $bodies_match"
    if [ "$bodies_match" -ne 1 ]; then
      echo "    first differing line(s) (diff $a / $b, normalised):"
      diff "$ba.norm" "$bb.norm" | head -5 | sed 's/^/    /'
    fi
    FAILED=1; rm -f "$ha" "$hb" "$ba" "$bb" "$ba.norm" "$bb.norm"; return
  fi
  rm -f "$ha" "$hb" "$ba" "$bb" "$ba.norm" "$bb.norm"
  echo "  ✓ $a and $b answer identically ($sa, ${ta#Content-Type: }, ${ca#Cache-Control: }, same body modulo slug)"
}

# A logged-in admin page: 200 with the needle; with require_private=1 (production) also
# Cache-Control private + no-store (spec 4b §4.1). `next dev` sends its own no-store header.
check_logged_in() {  # check_logged_in <path> <needle> <require_private>
  local p="$1" needle="$2" private="$3" h b code cc found
  h=$(mktemp); b=$(mktemp)
  code=$(curl -sS -o "$b" -w '%{http_code}' -D "$h" --max-time 20 -b "__Host-orkideh-admin=$SMOKE_ADMIN_TOKEN" "$BASE$p") || {
    echo "  ✗ $p logged in — could not connect"; FAILED=1; rm -f "$h" "$b"; return; }
  cc=$(grep -i '^cache-control:' "$h" | tr -d '\r')
  found=0; grep -qF "$needle" "$b" && found=1
  if [ "$code" != 200 ] || [ "$found" -ne 1 ] || { [ "$private" = 1 ] && { [[ "$cc" != *private* ]] || [[ "$cc" != *no-store* ]]; }; }; then
    echo "  ✗ $p logged in — $code, '$cc', needle «$needle» found=$found"; FAILED=1
  else
    echo "  ✓ $p logged in ($code, ${cc#Cache-Control: })"
  fi
  rm -f "$h" "$b"
}

# The panel's words. None may appear in a logged-out response.
ADMIN_NEEDLES=("سرویس‌ها" "پرسنل" "ساعات کاری" "لینک‌های ورودی" "اطلاعات کلینیک" "ورودها" "خطاها" "خروج" "ورود به پنل")

panel_words() {  # panel_words <file> → prints the needles found, space separated
  local f="$1" n out=""
  for n in "${ADMIN_NEEDLES[@]}"; do grep -qF "$n" "$f" && out="$out «$n»"; done
  printf '%s' "$out"
}

# A logged-out inner panel page: the same status, Content-Type and Cache-Control as a path that
# never existed, the ordinary 404 page in the body, and none of the panel's words. Not
# byte-identical: once /admin is a real route Next renders its 404 from the route's own tree
# (spec 4b §2, measured 2026-10-03).
check_hidden() {  # check_hidden <path>
  local p="$1" ha hb ba sa sb ta tb ca cb leaked notfound
  ha=$(mktemp); hb=$(mktemp); ba=$(mktemp)
  sa=$(curl -sS -o "$ba" -w '%{http_code}' -D "$ha" --max-time 20 "$BASE$p") || {
    echo "  ✗ $p — could not connect"; FAILED=1; rm -f "$ha" "$hb" "$ba"; return; }
  sb=$(curl -sS -o /dev/null -w '%{http_code}' -D "$hb" --max-time 20 "$BASE/definitely-not-a-route") || {
    echo "  ✗ $p — could not connect for the baseline"; FAILED=1; rm -f "$ha" "$hb" "$ba"; return; }
  ta=$(grep -i '^content-type:' "$ha" | tr -d '\r'); tb=$(grep -i '^content-type:' "$hb" | tr -d '\r')
  ca=$(grep -i '^cache-control:' "$ha" | tr -d '\r'); cb=$(grep -i '^cache-control:' "$hb" | tr -d '\r')
  leaked=$(panel_words "$ba")
  notfound=0; grep -qF "یافت نشد" "$ba" && notfound=1
  if [ "$sa" != "$sb" ] || [ "$ta" != "$tb" ] || [ "$ca" != "$cb" ] || [ "$notfound" -ne 1 ] || [ -n "$leaked" ]; then
    echo "  ✗ $p — not hidden: status $sa/$sb, content-type '$ta'/'$tb', cache-control '$ca'/'$cb', 404 text $notfound, panel words:${leaked:- none}"
    FAILED=1
  else
    echo "  ✓ $p hidden ($sa, ${ca#Cache-Control: }, the 404 page, no panel words)"
  fi
  rm -f "$ha" "$hb" "$ba"
}

# Any other logged-out response: the expected status, a body, and none of the panel's words.
# An empty body fails: grepping nothing for panel words always passes (4b review M1).
check_no_panel_words() {  # check_no_panel_words <path> <expected-status> [extra curl args...]
  local p="$1" want="$2" b code leaked; shift 2
  b=$(mktemp)
  code=$(curl -sS -o "$b" -w '%{http_code}' --max-time 20 "$@" "$BASE$p") || {
    echo "  ✗ $p — could not connect"; FAILED=1; rm -f "$b"; return; }
  leaked=$(panel_words "$b")
  if [ "$code" != "$want" ]; then echo "  ✗ $p ($*) — expected $want, got $code"; FAILED=1
  elif [ ! -s "$b" ]; then echo "  ✗ $p ($code, $*) — empty body, nothing was checked"; FAILED=1
  elif [ -n "$leaked" ]; then echo "  ✗ $p ($code, $*) carries panel words:$leaked"; FAILED=1
  else echo "  ✓ $p ($code, $*) carries no panel words"; fi
  rm -f "$b"
}

# A logged-out RSC request, which is what a client navigation reads. Next answers a real route's
# RSC request without the matching _rsc hash with an empty 307 to `<path>?_rsc` (base-server.js),
# so the first hop proves nothing (4b review M1): assert it is that redirect, then follow it (curl
# keeps -H on a same-host redirect) and check the flight itself. Measured on Next 16.3.4,
# 2026-10-10: the followed flight is served with 200 (the HTML GET of the same path is the 404,
# check_hidden). Every flight embeds the 404 body, so «یافت نشد» only proves a real flight came
# back; the panel words decide (the login's flight fails on «ورود به پنل»). If a Next upgrade
# changes the hops, match what is observed.
check_rsc_hidden() {  # check_rsc_hidden <path>
  local p="$1" hop b code leaked
  hop=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 20 -H 'RSC: 1' "$BASE$p") || {
    echo "  ✗ $p (RSC) — could not connect"; FAILED=1; return; }
  case "$hop" in
    "307 $BASE$p?_rsc"*) ;;
    *) echo "  ✗ $p (RSC) — expected an empty 307 to $p?_rsc…, got: $hop"; FAILED=1; return ;;
  esac
  b=$(mktemp)
  code=$(curl -sS -L -o "$b" -w '%{http_code}' --max-time 20 -H 'RSC: 1' "$BASE$p") || {
    echo "  ✗ $p (RSC, followed) — could not connect"; FAILED=1; rm -f "$b"; return; }
  leaked=$(panel_words "$b")
  if [ "$code" != 200 ] || [ ! -s "$b" ] || ! grep -qF "یافت نشد" "$b" || [ -n "$leaked" ]; then
    echo "  ✗ $p (RSC, followed) — status $code, $(wc -c < "$b" | tr -d ' ') bytes, 404 text $(grep -cF "یافت نشد" "$b"), panel words:${leaked:- none}"
    FAILED=1
  else
    echo "  ✓ $p (RSC) the empty 307, then a flight with no panel words ($code)"
  fi
  rm -f "$b"
}

echo "Smoke test against $BASE (ADMIN_GATE=$ADMIN_GATE)"
echo

if [ "$ADMIN_GATE" = "closed" ]; then
  # ---- production mode: Task 14's gate must be closing /admin --------------
  check /                    200
  check /admin                404
  check /admin/services       404
  check /admin/staff          404
  check /admin/hours          404
  check /admin/concerns       404
  check /admin/services       404 "" POST
  check /nobat              200 "نوبت‌گیری"
  check /nobat/never-existed 404
  check /khadamat/never-existed 404
  # Trailing-slash normalisation redirects any path — real route or not — to
  # its slash-free form before routing decides whether it exists. /admin/ and
  # /definitely-not-a-route/ both redirect the same way (308, to the slash-
  # free path); the checks above already prove the slash-free form is gated.
  # If a future Next version changes this to answer 404 directly, update the
  # expectation below to match what was actually observed, not what seems
  # more "correct" in the abstract.
  check "/admin/"              308
  check /Admin                404
  check "/admin%2Fservices"    404
  check_equivalent /admin/services /definitely-not-a-route
  # Every client navigation and <Link> prefetch sends RSC: 1. A config
  # rewrite used to stamp x-nextjs-rewritten-path on a response like this
  # one; with /admin left out of the build entirely there is no rewrite to
  # stamp, so the RSC response must be exactly as unremarkable as the plain
  # GET one.
  check_equivalent /admin/services /definitely-not-a-route -H 'RSC: 1'
  # The encoded-path oracle round 1 found and left open: Next's filesystem
  # check also tries the decoded path, and used to answer with a different
  # Cache-Control when the decoded form was a real route. With /admin not a
  # route in a gated build, there is no decoded match to diverge on.
  check_equivalent "/%61dmin" "/%64efinitely-not-a-route"
  # ---------------------------------------------------------------------------
elif [ "$ADMIN_GATE" = "auth" ]; then
  # ---- an open production build: /admin is the login, everything inside it is hidden ----
  check /                 200
  check /admin            200 "ورود به پنل"
  for p in /admin/services /admin/staff /admin/hours /admin/concerns /admin/clinic /admin/logins /admin/errors /admin/never-existed; do
    check_hidden "$p"
  done
  check /admin/services   404 "" POST
  check_rsc_hidden /admin/services
  check_no_panel_words "/%61dmin/services" 404
  check /nobat              200 "نوبت‌گیری"
  if [ -z "${SMOKE_ADMIN_TOKEN:-}" ]; then
    echo "  ✗ SMOKE_ADMIN_TOKEN unset — the logged-in checks did not run (checks/smoke-session.ts, same AUTH_SECRET as the server)"; FAILED=1
  else
    for p in /admin/services /admin/logins /admin/errors; do check_logged_in "$p" "خروج" 1; done
  fi
else
  # ---- dev-server mode: edit this list per project --------------------------
  # Orkideh, 2026-09-10 (Task 7, updated Task 14): the admin screens for
  # services and staff exist; phase 4b puts the login in front of them.
  # A production build is open since phase 4b (.env.production; ADMIN_GATE=auth
  # checks it) and gated with ADMIN_AUTH_READY=0 (ADMIN_GATE=closed). This default
  # mode runs against `npm run dev`, where the gate's decision is "allow"
  # (the dev-server phase — next.config.ts derives this from Next's own
  # PHASE_DEVELOPMENT_SERVER, not from the host's NODE_ENV), so the panel's
  # routes exist here and answer as the session decides. Run
  # with ADMIN_GATE=closed against a production build to check the gate
  # actually closing, not just allowing.
  #   - /api/health        once a health route exists (phase 2+)
  #   - /booking, /panel/* etc. as Spec A/B screens are built
  check /                200
  # Phase 4b: logged out, /admin is the login and every inner page is the ordinary 404.
  check /admin            200
  for p in /admin/services /admin/staff /admin/hours /admin/concerns /admin/clinic; do check "$p" 404; done
  # Logged in, with a session from checks/smoke-session.ts (dev database only). Every skip fails.
  if [ -z "${SMOKE_ADMIN_TOKEN:-}" ]; then
    echo "  ✗ SMOKE_ADMIN_TOKEN unset — the logged-in panel checks did not run (checks/smoke-session.ts)"; FAILED=1
  else
    for p in /admin/services /admin/staff /admin/hours /admin/concerns /admin/clinic; do check_logged_in "$p" "خروج" 0; done
  fi
  # Phase 2 — the public booking flow. /nobat renders with or without services;
  # the slug routes answer one 404 for unknown, malformed and archived alike.
  check /nobat              200 "نوبت‌گیری"
  check /nobat/never-existed 404
  check "/nobat/Never-Existed" 404
  check /khadamat/never-existed 404
  # Set ARCHIVED_SLUG to a slug you archived in /admin/services to prove that an
  # archived service and a never-existed one are byte-equivalent.
  if [ -n "${ARCHIVED_SLUG:-}" ]; then
    check_equivalent "/nobat/$ARCHIVED_SLUG" /nobat/never-existed
    check_equivalent "/khadamat/$ARCHIVED_SLUG" /khadamat/never-existed
  fi
  # check /api/health  200
  # check /p/1         200  "some text that only renders when the DB answered"
  # ---------------------------------------------------------------------------
fi

# Set LIVE_SLUG to a slug that is active in /admin/services to prove the two
# public pages render for a real service, in either mode. The needles are
# words only those components put on the page: BookingFlow's step-2 section
# «انتخاب زمان» (drawn with or without a doctor) and ServicePoster's «تومان»
# beside the price — neither appears on the 404 page (whose «نوبت بگیرید» is
# why the service page's button text cannot be the needle).
if [ -n "${LIVE_SLUG:-}" ]; then
  check "/nobat/$LIVE_SLUG"    200 "انتخاب زمان"
  check "/khadamat/$LIVE_SLUG" 200 "تومان"
fi

echo
if [ "$FAILED" -ne 0 ]; then
  echo "SMOKE TEST FAILED — the app is not serving what it should."
  exit 1
fi
echo "All good."
