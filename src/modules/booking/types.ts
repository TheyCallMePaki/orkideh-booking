import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'

/**
 * What every repo function takes as its first argument.
 *
 * `PgDatabase` rather than the union of the two concrete clients (postgres-js
 * in production, PGlite in tests) because the booking write in `book.ts` runs
 * inside `db.transaction(async (tx) => …)` and passes `tx` on to
 * `upsertContact` and `createAppointment`. A `PgTransaction` is a `PgDatabase`;
 * it is not a `PostgresJsDatabase`. Both concrete clients still satisfy this —
 * verified with `tsc` on 2026-09-11 before the type was changed.
 *
 * `Record<string, unknown>` for the schema generic: no repo uses the relational
 * `db.query.*` API, so the precise schema type buys nothing and would drag
 * `schema.ts` into this file.
 */
export type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>
