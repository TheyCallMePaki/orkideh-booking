/**
 * Source-level guard for the admin action boundary.
 *
 * Why: Next binds a server action to the page "workers" that import it —
 * see checks/admin-actions.mjs for the full mechanism. Today every action
 * in src/app/admin/**\/actions.ts is imported only by files under
 * src/app/admin/, so next.config.ts's build-time pageExtensions gate (see
 * admin-route-files.test.ts) is the only thing standing between the panel
 * and the open internet — in a gated build /admin is not a route at all, so
 * there is no worker to wire an action to. If the gate is open and any
 * non-admin page or shared component ever imports one of those actions
 * modules, Next wires the action to that page's worker too, and the gate
 * never sees the request that invokes it.
 *
 * This fails the moment a file outside src/app/admin/ imports something
 * from inside it. It cannot see a *transitive* import through a shared
 * component that itself imports an admin action re-exported some other
 * way — checks/admin-actions.mjs is the build-level companion that catches
 * that case, by reading what Next actually wired after a real build.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const SRC = join(process.cwd(), 'src')
const ADMIN = join(SRC, 'app', 'admin')

function walk(dir: string): string[] {
  let out: string[] = []
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) out = out.concat(walk(p))
    else out.push(p)
  }
  return out
}

// Every import/require specifier that could resolve inside src/app/admin/:
// the absolute alias, a relative path at any depth, or a bare path built
// from the app directory name.
const ADMIN_MARKERS = ['@/app/admin/', './admin/', '../admin/', 'app/admin/']

const IMPORT_SPECIFIER =
  /(?:\bfrom\s+|\bimport\s+|\bimport\s*\(|\brequire\s*\()['"`]([^'"`]+)['"`]/g

function findAdminImport(source: string): string | null {
  for (const m of source.matchAll(IMPORT_SPECIFIER)) {
    const spec = m[1]
    if (ADMIN_MARKERS.some((marker) => spec.includes(marker))) return spec
  }
  return null
}

describe('nothing outside src/app/admin imports an admin module', () => {
  const files = walk(SRC).filter((f) => {
    if (!/\.(ts|tsx)$/.test(f)) return false
    if (f === join(ADMIN, '') || f.startsWith(ADMIN + sep)) return false
    if (f.split(sep).includes('__tests__')) return false
    return true
  })

  for (const file of files) {
    const rel = relative(SRC, file)
    it(`${rel} does not import from src/app/admin`, () => {
      const source = readFileSync(file, 'utf8')
      const match = findAdminImport(source)
      expect(
        match,
        `${rel} imports "${match}" — an admin actions/module must only be ` +
        `imported by files under src/app/admin/, or Next wires it to that ` +
        `importer's page too and the /admin gate in next.config.ts never ` +
        `sees the request that invokes it.`
      ).toBeNull()
    })
  }
})
