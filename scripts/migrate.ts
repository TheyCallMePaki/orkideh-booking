/**
 * Applies every outstanding migration to a real Postgres.
 *
 *   DATABASE_URL='postgres://user:pass@host:5432/relstatus' npm run db:migrate
 *
 * Safe to run twice: the ledger inside `applyMigrations` skips what has already been
 * applied, and prints so rather than staying silent.
 *
 * This is the production counterpart to `scripts/dev-db.ts`, which does the same thing
 * to PGlite. Both go through `applyMigrations`, so the two schemas cannot drift.
 */
import postgres from 'postgres'
import { applyMigrations, postgresJsClient } from '../src/db/migrate.ts'

/**
 * A migration tool must never invent its own target. An empty DATABASE_URL that quietly
 * fell back to a local default would rewrite the wrong schema and look like it worked.
 */
export function assertDatabaseUrl(env: Record<string, string | undefined>): string {
  const url = env.DATABASE_URL?.trim()
  if (!url) throw new Error('DATABASE_URL is not set. Refusing to guess a database.')
  if (!/^postgres(ql)?:\/\//.test(url)) {
    throw new Error(`DATABASE_URL is not a postgres:// url: ${url}`)
  }
  return url
}

/**
 * Hides the credentials before a url is printed or logged. Redacts
 * everything between `//` and `@` — not just the password — because the
 * username alone (often the database name or an account id on managed
 * Postgres) is still a credential worth keeping out of a deploy log.
 */
export function redact(url: string): string {
  return url.replace(/:\/\/[^@/]*@/, '://***@')
}

export async function main() {
  const url = assertDatabaseUrl(process.env)
  console.log(`Migrating ${redact(url)}`)

  // `CREATE TABLE IF NOT EXISTS` on the ledger raises a NOTICE on every run after the
  // first, and postgres-js prints the whole notice object by default. On a deploy that
  // is eight lines of noise above the one line anybody reads.
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    const applied = await applyMigrations(postgresJsClient(sql))
    if (applied.length === 0) {
      console.log('Nothing to apply — the database is already up to date.')
    } else {
      console.log(`Applied ${applied.length} migration(s):`)
      for (const file of applied) console.log(`  ${file}`)
    }
  } finally {
    await sql.end()
  }
}

// Run only when invoked directly, so the tests can import the helpers above without
// opening a connection.
//
// Not top-level await: `tsx` compiles this directory as CJS (there is no "type": "module"
// in package.json) and rejects it outright. A .catch chain also gives the shell a real
// exit code, which a migration step in a deploy script needs.
if (process.argv[1]?.endsWith('migrate.ts')) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
