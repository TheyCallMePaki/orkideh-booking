import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '@/modules/booking/schema'

let cached: ReturnType<typeof drizzle> | null = null

/**
 * How many connections the pool may open. `postgres-js` defaults to 10 and that is
 * right against a real Postgres, so production never sets this.
 *
 * The local environment example sets `DB_POOL_MAX=1` because
 * `npm run dev:db` is PGlite behind a socket server that serves a single connection.
 * Left at 10 it accepted the first and reset the other nine mid-query, and every
 * db-backed page 500'd with `read ECONNRESET` buried under a Drizzle "Failed query".
 * See `scripts/dev-db.ts` for why raising the server's limit instead is worse.
 */
const poolMax = Number(process.env.DB_POOL_MAX ?? 10)

export function getDb() {
  if (!cached) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    cached = drizzle(postgres(url, { max: poolMax }), { schema })
  }
  return cached
}
