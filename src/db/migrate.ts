import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Sql } from 'postgres'

const LEDGER = '__applied_migrations'

/**
 * The narrowest client `applyMigrations` needs. PGlite satisfies it as-is; postgres-js
 * reaches it through `postgresJsClient` below.
 *
 * This type exists so there is exactly ONE migration path. Writing a second migrator for
 * production is how a dev schema and a production schema drift apart, and that drift is
 * invisible until deploy day — which is the failure this file's original comment was
 * already trying to prevent, back when both callers happened to be PGlite.
 */
export type MigrationClient = {
  exec(sql: string): Promise<unknown>
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>
}

/**
 * Applies every generated Drizzle migration, in filename order, to a PGlite client.
 *
 * Shared by the test database and the local dev database so the two can never drift —
 * a migration only one of them applies is a bug nobody sees until deploy day.
 *
 * Which files have run is recorded in a ledger table, because the generated SQL is not
 * idempotent (`CREATE TYPE ... AS ENUM`, no IF NOT EXISTS) and the dev database in
 * `.pglite/` survives restarts. Skipping applied files must never mean skipping new
 * ones: a migration added tomorrow still reaches a database migrated today.
 *
 * This is not Drizzle's own migrator and does not pretend to be. It exists because two of
 * its three callers are PGlite, which `drizzle-kit migrate` does not drive — and the third
 * is production, which reaches it through `postgresJsClient`.
 *
 * Returns the filenames applied on this run, newest-last, and an empty array when there
 * was nothing to do. `scripts/migrate.ts` prints it and the restore drill asserts on it.
 */
export async function applyMigrations(
  client: MigrationClient,
  dir = join(process.cwd(), 'drizzle'),
): Promise<string[]> {
  await client.exec(
    `CREATE TABLE IF NOT EXISTS ${LEDGER} (
       name text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     );`,
  )
  const { rows } = await client.query<{ name: string }>(`SELECT name FROM ${LEDGER}`)
  const already = new Set(rows.map((r) => r.name))

  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()

  const applied: string[] = []
  for (const file of files) {
    if (already.has(file)) continue
    const sql = readFileSync(join(dir, file), 'utf8')
    // BEGIN/COMMIT around the whole file, ledger insert included: a generated
    // migration is often several statements (a type, then a table, then a
    // constraint), and a failure partway through would otherwise leave the
    // schema in a state no file on disk describes — half-applied, and silent
    // until whatever the next migration assumed already existed breaks. None
    // of the generated SQL uses CREATE INDEX CONCURRENTLY or another
    // statement that Postgres refuses inside a transaction block.
    await client.exec('BEGIN')
    try {
      for (const stmt of sql.split('--> statement-breakpoint')) {
        if (stmt.trim()) await client.exec(stmt)
      }
      await client.query(`INSERT INTO ${LEDGER} (name) VALUES ($1)`, [file])
      await client.exec('COMMIT')
    } catch (err) {
      await client.exec('ROLLBACK')
      throw err
    }
    applied.push(file)
  }
  return applied
}

/**
 * Wraps a postgres-js connection in the interface above.
 *
 * `sql.unsafe` is correct here rather than a hazard: the text is our own migration files
 * read off disk, and the one parameterised call passes the filename as $1 instead of
 * interpolating it. It also uses the simple query protocol, which is what lets a single
 * migration chunk carry more than one statement.
 */
export function postgresJsClient(sql: Sql): MigrationClient {
  return {
    exec: (text: string) => sql.unsafe(text),
    query: async <T,>(text: string, params: unknown[] = []) => ({
      rows: (await sql.unsafe(text, params as never)) as unknown as T[],
    }),
  }
}
