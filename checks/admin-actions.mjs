#!/usr/bin/env node
/**
 * Build-level guard for the admin action boundary.
 *
 * Run AFTER `next build`:  node checks/admin-actions.mjs
 * (or an alternate manifest for testing:  node checks/admin-actions.mjs <path-to-manifest.json>)
 *
 * What this checks: every server action in the manifest is classified by
 * where it is DEFINED (action.filename), not by where it happens to be
 * wired:
 *
 *   - under src/app/admin/            → admin action. Must be WIRED only to
 *     app/admin/* workers. Next binds a server action to the page
 *     "workers" that import it — if any file outside src/app/admin/ (or a
 *     shared component rendered on a non-admin page) ever imports an admin
 *     `actions.ts` module, that action becomes invocable from wherever that
 *     worker's page is served, bypassing the /admin gate entirely. This
 *     check reads Next's own record of what actually got wired — the
 *     post-build `.next/server/server-reference-manifest.json` — and fails
 *     if an admin action's worker is not an admin page.
 *   - listed in PUBLIC_ACTION_FILES  → public action. Counted, not verified
 *     against any worker boundary — since Task 8/9 a public booking page
 *     legitimately calls a public server action, so that wiring is out of
 *     this check's scope by design.
 *   - anything else                  → HARD FAILURE. An action file this
 *     script has never been told about is either a new admin module that
 *     should live under src/app/admin/, or a new public module someone
 *     forgot to allow-list — either way, silently bucketing it as "public"
 *     would let an admin action past the gate unchecked. Failing closed
 *     means every new action file has to be classified on purpose.
 *
 * An admin action with zero workers is not actually verified by the loop
 * below (there is nothing to check it against) — it is printed as a
 * warning, not silently folded into the passing count.
 *
 * In a GATED build (next.config.ts's pageExtensions leaves `admin.tsx` out)
 * the admin route files aren't routes at all, so no admin action is wired
 * to anything — the manifest has zero admin action ids. That is the
 * expected, passing state; this script says so explicitly rather than
 * printing a count that looks like nothing was checked. It still fails on
 * any admin action wired to a non-admin worker, which can only happen when
 * the gate is open (ADMIN_AUTH_READY=1 at build time) and something leaked
 * an import outside src/app/admin/ — that is the hazard this check exists
 * to catch.
 *
 * Companion to src/__tests__/admin-actions-boundary.test.ts, which catches
 * the same hazard from source, before a build even runs. That test can only
 * see literal import specifiers; a transitive import through a shared
 * component could slip past it but still shows up here, because Next
 * resolves the real page-worker graph, not just direct imports.
 *
 * Wired as `npm run check:actions`. Not run from checks/smoke.sh's closed
 * mode — smoke needs a running server; this needs a build, not a server.
 */
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Action files outside src/app/admin/ that are known, deliberate public
// server actions. Anything not under src/app/admin/ and not listed here
// fails the build — see the header comment for why.
const PUBLIC_ACTION_FILES = ['src/app/(site)/nobat/actions.ts']

// The two admin actions that answer without a session: the login form's (spec 4b §4.1). Every
// other admin action calls requireAdmin() first, which src/app/admin/__tests__/require-admin.test.ts
// proves from the syntax tree; this proves no other export of the login file got wired.
const LOGIN_ACTION_FILE = 'src/app/admin/login/actions.ts'
const LOGIN_ACTIONS = new Set(['requestAdminCodeAction', 'verifyAdminCodeAction'])
const loginSeen = new Set()

const root = process.cwd()
const manifestPath = process.argv[2]
  ? resolve(process.argv[2])
  : join(root, '.next', 'server', 'server-reference-manifest.json')

if (!existsSync(manifestPath)) {
  console.error(`No ${manifestPath} — run \`next build\` first.`)
  process.exit(2)
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const fail = []
const warn = []
let total = 0
let publicTotal = 0

function normaliseFilename(filename) {
  return (filename ?? '').replace(/\\/g, '/')
}

function describe(action, actionId) {
  return `${action.exportedName ?? '(unknown export)'} (${action.filename ?? 'unknown file'}, action ${actionId})`
}

for (const runtime of ['node', 'edge']) {
  const actions = manifest[runtime] ?? {}
  for (const [actionId, action] of Object.entries(actions)) {
    const filename = normaliseFilename(action.filename)
    const workers = Object.keys(action.workers ?? {})

    if (filename.startsWith('src/app/admin/')) {
      total += 1
      if (workers.length === 0) {
        warn.push(`${describe(action, actionId)} has zero workers — not actually checked by this run.`)
      }
      for (const worker of workers) {
        if (!worker.startsWith('app/admin/')) {
          fail.push(
            `${describe(action, actionId)} is wired to worker "${worker}" — not under app/admin/.`
          )
        }
      }
      // 4b review M4: require-admin.test.ts reads only actions.ts files, so an admin action defined
      // anywhere else (another 'use server' file, an inline directive) was checked by nothing.
      if (!filename.endsWith('/actions.ts')) {
        fail.push(`${describe(action, actionId)} is not in an actions.ts — the requireAdmin sweep (require-admin.test.ts) never read it.`)
      }
      if (filename === LOGIN_ACTION_FILE) {
        if (LOGIN_ACTIONS.has(action.exportedName)) loginSeen.add(action.exportedName)
        else fail.push(`${describe(action, actionId)} is in the login actions file but is not one of the two session-less login actions.`)
      }
    } else if (PUBLIC_ACTION_FILES.includes(filename)) {
      publicTotal += 1
    } else {
      fail.push(
        `${describe(action, actionId)} is defined in "${action.filename ?? 'unknown file'}", ` +
        'which is neither under src/app/admin/ nor in PUBLIC_ACTION_FILES — ' +
        'add it to PUBLIC_ACTION_FILES in checks/admin-actions.mjs if it is ' +
        'a public action, or move it under src/app/admin/ if it is an admin action.'
      )
    }
  }
}

if (fail.length) {
  console.error('ADMIN ACTION BOUNDARY VIOLATED:\n')
  for (const f of fail) console.error('  ✗ ' + f)
  console.error(
    '\nEither something outside src/app/admin/ imports an admin actions ' +
    'module (directly, or transitively through a shared component), so ' +
    'Next wired the action to a non-admin page too — that page can invoke ' +
    'the action directly, bypassing the gate — or an action file this ' +
    'script has never been told about showed up unclassified. Remove the ' +
    'stray import, or classify the file as shown above.'
  )
  process.exit(1)
}

for (const w of warn) console.warn('  ! ' + w)

// "Nothing measured" must not pass: the allow-list names public action
// files that exist, so a build whose manifest wired none of them means the
// manifest is stale, the path spelling drifted, or the build is not the one
// this script is reading — never a clean bill.
if (publicTotal === 0 && PUBLIC_ACTION_FILES.length > 0) {
  console.error(
    `NOTHING MEASURED: PUBLIC_ACTION_FILES lists ${PUBLIC_ACTION_FILES.length} file(s) ` +
    `(${PUBLIC_ACTION_FILES.join(', ')}) but the manifest wired no action from any of them. ` +
    'Is this the right build? Did the file move?'
  )
  process.exit(1)
}

if (total > 0 && loginSeen.size !== LOGIN_ACTIONS.size) {
  console.error(`OPEN BUILD WITHOUT ITS LOGIN: expected ${[...LOGIN_ACTIONS].join(', ')}; the manifest wired ${[...loginSeen].join(', ') || 'neither'}.`)
  process.exit(1)
}

if (total === 0) {
  console.log('0 admin actions in this build (gated) — /admin is not a route, so nothing was wired.')
} else {
  console.log(`All ${total} admin server action(s) are wired only to app/admin/* workers; ${loginSeen.size} of them (the login form's) answer without a session, every other one calls requireAdmin() first.`)
}
console.log(`${publicTotal} public actions on public workers.`)
