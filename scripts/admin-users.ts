/**
 * The only way onto the panel's staff list (spec 4b §1). Run on the server by Iliya; it is not a
 * URL or an action, so nothing on the internet reaches it, and running it already needs the
 * Liara login that holds the database password. The panel shows the list read-only.
 *
 *   npm run admin:add -- +98912xxxxxxx "نام"
 *   npm run admin:remove -- +98912xxxxxxx
 *   npm run admin:list
 *
 * Locally: DB_POOL_MAX=1 npx tsx --env-file=.env.local scripts/admin-users.ts list
 */
import { getDb } from '../src/db'
import type { Db } from '../src/modules/booking/types'
import { addAdminUser, listAdminUsers, removeAdminUser } from '../src/modules/booking/auth/admin-users'
import { RepoError } from '../src/modules/booking/repo/pg-error'

const USAGE = 'usage: admin-users.ts add <phone> <name> | remove <phone> | list'

export async function run(
  argv: string[],
  db: Db = getDb(),
  now: Date = new Date(),
  out: (line: string) => void = console.log,
): Promise<number> {
  const [cmd, phone, ...nameParts] = argv
  try {
    if (cmd === 'add' && phone && nameParts.length > 0) {
      const r = await addAdminUser(db, { phone, name: nameParts.join(' ') }, now)
      out(`${r.restored ? 'restored' : 'added'}: ${r.name} ${r.phone}`)
      return 0
    }
    if (cmd === 'remove' && phone) {
      const r = await removeAdminUser(db, phone, now)
      out(`removed: ${r.name}; ${r.endedSessions} open session(s) ended, ${r.revokedDevices} browser(s) forgotten`)
      return 0
    }
    if (cmd === 'list') {
      for (const u of await listAdminUsers(db)) {
        out(`${u.phone}  ${u.name}  last login: ${u.lastLoginAt ? u.lastLoginAt.toISOString() : 'never'}`)
      }
      return 0
    }
    out(USAGE)
    return 2
  } catch (e) {
    if (e instanceof RepoError) {
      out(e.message)
      return 1
    }
    throw e
  }
}

// Not top-level await: `tsx` compiles scripts/ as CJS. Never print an unexpected error's message:
// a driver error carries every bound parameter.
if (process.argv[1]?.endsWith('admin-users.ts')) {
  run(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => { console.error(e instanceof Error ? e.name : typeof e); process.exit(1) },
  )
}
