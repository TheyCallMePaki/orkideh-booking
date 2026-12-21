/**
 * Pulls only the SQLSTATE and the constraint name off a driver error —
 * nothing else.
 *
 * drizzle-orm wraps every driver error in a `DrizzleQueryError` whose own
 * `.message` bakes in the full query text AND every bound param, so the raw
 * driver error has to be read off `.cause` (falling back to the caught error
 * itself, in case something ever throws the driver error directly). The raw
 * error also carries a `.detail` field — Postgres's own unique-violation text
 * quotes the offending value there — which is why this helper never reads or
 * returns `.detail`, `.message`, or anything else off it: `code` and
 * `constraint` are the only two fields safe to keep, because a SQLSTATE and a
 * constraint name can never themselves be a کد ملی or a phone number. Other
 * repos that touch identity data should read errors through this same
 * narrow lens rather than let a driver error's `.message` reach a log.
 *
 * Different drivers spell the constraint field differently (PGlite/pg use
 * `constraint`; some wrappers use `constraint_name`), so both are checked.
 */
export function pgErrorInfo(err: unknown): { code?: string; constraint?: string } {
  const cause = err != null && typeof err === 'object' && 'cause' in err
    ? (err as { cause?: unknown }).cause
    : undefined
  const driverErr = (cause ?? err) as
    | { code?: unknown; constraint?: unknown; constraint_name?: unknown }
    | null
  const code = typeof driverErr?.code === 'string' ? driverErr.code : undefined
  const constraint =
    typeof driverErr?.constraint === 'string'
      ? driverErr.constraint
      : typeof driverErr?.constraint_name === 'string'
        ? driverErr.constraint_name
        : undefined
  return { code, constraint }
}

export type PgErrorRule = { code: string; constraint?: string; message: string }

/**
 * An error the repo layer wrote for a person to read: a Persian message with
 * nothing interpolated into it. Every Persian throw in this directory is one
 * of these — a not-found, a sanitised constraint violation, a refused input.
 *
 * The class exists so a caller can tell "we said no, in words" from "something
 * crashed": in a production build React forwards only a digest for a thrown
 * error, so a form action has to RETURN the message instead, and it must
 * only ever return messages that were written to be shown. Anything that is
 * not a RepoError (or the app's own FormError) gets a fixed generic line.
 *
 * `name` is set explicitly rather than relied on from the class, so the check
 * survives two copies of this module ending up in one process.
 */
export class RepoError extends Error {
  override name = 'RepoError'
}

/**
 * Turn a driver error into a Persian message, keeping only the SQLSTATE and
 * the constraint name. The original error, its message, its detail and its
 * bound parameters are dropped on purpose — see pgErrorInfo above.
 */
export function sanitisePgError(err: unknown, rules: PgErrorRule[], fallback: string): never {
  const { code, constraint } = pgErrorInfo(err)
  for (const r of rules) {
    if (r.code === code && (r.constraint === undefined || r.constraint === constraint)) {
      throw new RepoError(r.message)
    }
  }
  throw new RepoError(fallback, { cause: { code, constraint } })
}
