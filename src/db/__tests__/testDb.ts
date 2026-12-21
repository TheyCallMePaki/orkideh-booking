import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { drizzle } from 'drizzle-orm/pglite'
import { applyMigrations } from '@/db/migrate'
import * as schema from '@/modules/booking/schema'

/**
 * Truncated between tests, in this order. Anything with a foreign key must
 * come before what it points at; CASCADE makes that lenient but keep the
 * order honest anyway.
 */
const TABLES: string[] = [
  'audit_log', 'admin_sessions', 'admin_code_requests', 'error_log',
  'appointments',
  'otp_challenges', 'admin_devices', 'admin_users',
  'contacts', 'businesses', 'staff_services', 'time_off', 'breaks', 'working_hours', 'staff',
  'service_advisories', 'concerns', 'services',
]

/**
 * Boots an in-process Postgres and applies every generated migration.
 *
 * Booting PGlite costs seconds, so create this ONCE per test file in
 * `beforeAll` and call `reset()` in `beforeEach` to clear state between
 * tests. Creating it per-test blows Vitest's hook timeout.
 *
 * `btree_gist` is loaded here because migration 0010 runs `CREATE EXTENSION`
 * — PGlite only knows an extension it was handed at construction.
 */
export async function createTestDb() {
  const client = new PGlite({ extensions: { btree_gist } })
  await applyMigrations(client)

  return {
    db: drizzle(client, { schema }),
    reset: async () => {
      await client.exec(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE;`)
    },
    close: () => client.close(),
  }
}
