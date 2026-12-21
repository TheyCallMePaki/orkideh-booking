/**
 * Mints one admin session for the test staff number and prints its token, for the smoke test's
 * logged-in checks and for browsing the panel on a production build, where no SMS can go out.
 * The dev database only (assertLocalDatabase). Run it with the same AUTH_SECRET as the server
 * it is for (none for `npm run dev`):
 *
 *   SMOKE_ADMIN_TOKEN=$(DB_POOL_MAX=1 npx tsx --env-file=.env.local checks/smoke-session.ts) npm run smoke
 */
import { getDb } from '../src/db'
import { assertLocalDatabase } from '../scripts/seed-dev'
import { activeAdminByPhone } from '../src/modules/booking/auth/admin-users'
import { createSession } from '../src/modules/booking/auth/sessions'

const TEST_STAFF_PHONE = '+989120000001'

async function main() {
  assertLocalDatabase(process.env)
  const db = getDb()
  const user = await activeAdminByPhone(db, TEST_STAFF_PHONE)
  if (!user) throw new Error('smoke-session: the test staff number is not seeded; run scripts/seed-dev.ts')
  const { token } = await createSession(db, user.id, new Date())
  console.log(token)
}

main().then(
  () => process.exit(0),
  (e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1) },
)
