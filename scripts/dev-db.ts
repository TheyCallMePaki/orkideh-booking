/**
 * A local Postgres for `npm run dev`, with no Postgres installed.
 *
 * PGlite is Postgres compiled to WASM; `PGLiteSocketServer` puts it behind the real
 * Postgres wire protocol on a TCP port. The app therefore talks to it through the
 * ordinary `postgres-js` driver and cannot tell it apart from Liara's database —
 * which is the point: no dev-only branch anywhere in `src/`.
 *
 * The data directory persists between runs, so a seeded panel survives a restart.
 * PGlite takes one process at a time, so nothing else may open `.pglite/` while
 * this is running — that includes a second copy of this script.
 *
 * **Two numbers have to agree here, and neither default is right.**
 *
 * `maxConnections` defaults to **1** and `postgres-js` opens a pool of **10**, so the
 * server accepted one connection and reset the rest mid-query. Every db-backed page
 * 500'd with a Drizzle "Failed query" wrapping a bare `read ECONNRESET` — which reads
 * like a network fault, or a bad migration, and is neither.
 *
 * Raising this alone is not the fix either: every TCP connection shares **one** PGlite
 * session, and Drizzle sends every query through postgres-js's *unnamed* prepared
 * statement, so connections overwrite each other's and queries fail with `26000`. So
 * both ends move — the pool is pinned to one connection per client by `DB_POOL_MAX=1`
 * in `.env.local.example`, and this limit only has to cover how many *clients* there are.
 *
 * **That race is narrowed, not closed, and this is the honest trade.** One connection
 * per client removes all overlap *within* a client, which is where the ten-deep pool
 * was generating it. Across clients it remains possible: 28 requests fired at once put
 * one `26000` in the log. Ordinary browsing does not — three full sweeps of every
 * screen, serially, are clean. The alternative is the deterministic total failure
 * above, so a rare flake under artificial load is the better of the two. If one ever
 * shows up while clicking around, reload; it is this, and it is not in `src/`.
 *
 * One overlap is deterministic: `onRequestError` (src/instrumentation.ts) writes to «خطاها» from
 * its own bundle, so its own connection, while the failing page's layout is still querying. On
 * `npm run start` every crash therefore counts twice and logs a second "Failed query" (`08P01`,
 * "bind message supplies 2 parameters, but prepared statement "" requires 9"). Measured in 4b T8;
 * `next dev` and a real Postgres, a session per connection, count once.
 *
 * There is more than one, which is the part worth writing down. Next bundles route
 * handlers and pages separately, so `getDb()`'s module-level cache exists **once per
 * bundle** — `/api/health` and `/settings` each open their own connection. Whichever
 * ran first worked and the other was refused, so for a while `/api/health` reported
 * `{"ok":true,"db":true}` while every page was failing. The one endpoint whose job is
 * to say the database is reachable was the only thing that could not see the problem.
 *
 * Run it in its own terminal and leave it running:  npm run dev:db
 */
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { applyMigrations } from '../src/db/migrate.ts'

const PORT = Number(process.env.DEV_DB_PORT ?? 5433)

/**
 * One per client, not one per query — every client is pinned to a single connection by
 * `DB_POOL_MAX`. This covers the app's bundles plus a `seed` or `capture` run alongside.
 */
const MAX_CONNECTIONS = 8

// Wrapped in an async function rather than top-level await: `tsx` compiles this
// directory as CJS (there is no "type": "module" in package.json — same reason
// `scripts/migrate.ts` structures its own entry point this way), and CJS output
// does not support top-level await.
async function main() {
  const db = await PGlite.create({ dataDir: '.pglite', extensions: { btree_gist } })
  await applyMigrations(db)

  const server = new PGLiteSocketServer({
    db,
    port: PORT,
    host: '127.0.0.1',
    maxConnections: MAX_CONNECTIONS,
  })
  await server.start()

  console.log(`\n  dev database listening on 127.0.0.1:${PORT}`)
  console.log(`  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`)
  console.log(`  ctrl-c to stop\n`)

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, async () => {
      await server.stop()
      await db.close()
      process.exit(0)
    })
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
