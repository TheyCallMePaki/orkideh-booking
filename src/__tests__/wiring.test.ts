/**
 * IDEA 1 — "check every button is connected"
 *
 * Copy into src/__tests__/ at the start of a project.
 *
 * Why this exists: in RelStatus, invite / cut / hold all had finished services,
 * routes, tests and Persian copy — and NO UI WHATSOEVER. 787 tests were green
 * the whole time, because tests covered services and routes exhaustively and
 * nobody ever asserted that a component fetches them.
 *
 * This fails the moment an API route exists that nothing in the app calls.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const SRC = join(process.cwd(), 'src')
const API = join(SRC, 'app', 'api')

/**
 * Routes that legitimately have no component calling them. Keep this SHORT.
 *
 * Orkideh, 2026-09-10 (Task 1): no `src/app/api/*` routes exist yet — this
 * test currently has nothing to check and passes vacuously. When the booking
 * module's API routes land (slot availability, OTP verify, admin CRUD) and
 * later when `/api/cron/reminders` and `/api/cron/holds` (phase 5) and
 * `/api/webhooks/*` (phase 3, gateway callback) are added, they are exempt
 * for the reasons below. Add project-specific exemptions here as they come
 * up — do not let this list grow long.
 */
const NO_CALLER_OK = [
  /^\/api\/cron\//,     // called by the server's crontab
  /^\/api\/health$/,    // called by uptime checks
  /^\/api\/webhooks?\//, // called by an external provider
]

function walk(dir: string): string[] {
  let out: string[] = []
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) out = out.concat(walk(p))
    else out.push(p)
  }
  return out
}

function routePaths(): string[] {
  try { statSync(API) } catch { return [] }
  return walk(API)
    .filter(f => /route\.(ts|tsx|js)$/.test(f))
    .map(f => '/' + relative(SRC, f).split(sep).slice(1, -1).join('/'))
    // app/api/foo/route.ts -> /api/foo ; dynamic segments become a wildcard
    .map(p => p.replace(/\[[^\]]+\]/g, '*'))
}

function allSource(): string {
  return walk(SRC)
    .filter(f => /\.(ts|tsx|js|jsx)$/.test(f) && !f.includes('__tests__'))
    .map(f => readFileSync(f, 'utf8'))
    .join('\n')
}

describe('every API route is actually called from the app', () => {
  const source = allSource()
  const routes = routePaths()

  // A suite with zero `it()` calls is a Vitest failure ("No test found in
  // suite"), which would fail a project's very first build before any
  // src/app/api/* route exists. This keeps the file honest instead: it
  // names the actual state rather than asserting nothing.
  if (routes.length === 0) {
    it('has no src/app/api/* routes yet', () => {
      expect(routes).toEqual([])
    })
  }

  for (const route of routes) {
    const exempt = NO_CALLER_OK.some(re => re.test(route))
    const label = exempt ? `${route} (exempt)` : route

    it(label, () => {
      if (exempt) return
      // match the literal path, allowing template literals and query strings
      const needle = route.replace(/\*/g, '[^\'"`]*')
      const re = new RegExp(`['"\`]${needle}(\\?|['"\`]|\\$\\{)`)
      expect(
        re.test(source),
        `No component or hook fetches ${route}. ` +
        `Either wire it to a screen, delete it, or add it to NO_CALLER_OK with a reason.`
      ).toBe(true)
    })
  }
})
