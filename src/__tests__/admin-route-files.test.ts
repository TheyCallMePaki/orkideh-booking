/**
 * Guards the build-time gate itself (next.config.ts): every Next route file
 * under src/app/admin/ must carry the `.admin.tsx` extension, never the
 * ordinary `page.tsx`/`layout.tsx`/etc. convention.
 *
 * Why this matters: next.config.ts only conditionally ADDS `admin.tsx` to
 * `pageExtensions` when ADMIN_AUTH_READY=1 at build time — it never removes
 * the ordinary extensions. A stray `src/app/admin/page.tsx` would be a real
 * Next route in EVERY build, gated or not, and nothing else in this project
 * would notice: `admin-actions-boundary.test.ts` only checks import
 * specifiers, and `checks/admin-actions.mjs` only checks server actions, not
 * page/layout/route files with no action of their own.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ADMIN = join(process.cwd(), 'src', 'app', 'admin')

/** The Next.js file-convention names this project's gate depends on catching. */
const ROUTE_FILE = /^(page|layout|error|loading|template|not-found|default|route)\.(tsx|ts|jsx|js)$/
/**
 * Next's metadata files are routes too, a static `icon.png` included, and pageExtensions does not
 * gate a static one at all (fix-wave review F3). `opengraph-image.admin.tsx` is the gated form;
 * require-admin.test.ts refuses that one, since no page's requireAdmin() runs before it.
 */
const METADATA_FILE = /^(opengraph-image|twitter-image|icon|apple-icon|favicon|sitemap|robots|manifest)\d*\.[a-z]+$/i

function walk(dir: string): string[] {
  let out: string[] = []
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) out = out.concat(walk(p))
    else out.push(p)
  }
  return out
}

describe('every Next route file under src/app/admin/ carries the .admin.tsx gate', () => {
  const files = walk(ADMIN).filter((f) => !f.split(sep).includes('__tests__'))

  for (const file of files) {
    const rel = relative(ADMIN, file)
    const base = file.split(sep).pop() ?? ''
    it(`${rel} is not a bare Next route-convention file`, () => {
      expect(
        ROUTE_FILE.test(base),
        `${rel} is named like a Next route file (${base}) without the .admin.tsx ` +
        `extension the build-time gate in next.config.ts depends on. A file named ` +
        `exactly "page.tsx"/"layout.tsx"/etc. under src/app/admin/ is a real route in ` +
        `every build, gated or not. Rename it to carry ".admin" before the extension ` +
        `(e.g. "${base.replace(/\.(tsx|ts|jsx|js)$/, '.admin.$1')}"), or move it out of ` +
        `src/app/admin/ if it was never meant to be a route.`,
      ).toBe(false)
      expect(
        METADATA_FILE.test(base),
        `${rel} is a Next metadata file (${base}): a route in every build, gated or not, that no ` +
        `requireAdmin() runs before. Move it out of src/app/admin/.`,
      ).toBe(false)
    })
  }
})
