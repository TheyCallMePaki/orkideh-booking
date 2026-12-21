import { desc, gte, lt, sql } from 'drizzle-orm'
import { errorLog } from '../schema'
import type { Db } from '../types'

/**
 * The failures the module handles itself and reports (spec 4b §6). «خطاها» shows a fixed
 * Persian line for each; a crash is recorded by the app as `<routeType>:<ErrorName>` instead.
 */
export type HandledFailure = 'sms_failed' | 'daily_ceiling' | 'login_locked' | 'auth_secret_missing'

/**
 * How the module reports one. The app passes a writer in, because the module may not import
 * `src/lib/` (CONTEXT §Engineering rulings). `source` is `otp:<purpose>` or `admin_login`.
 */
export type ReportFailure = (failure: HandledFailure, source: string) => void | Promise<void>

/** Calls the reporter and never throws: a failure to log must not change what the person is told. */
export async function reportSafely(report: ReportFailure | undefined, failure: HandledFailure, source: string): Promise<void> {
  if (!report) return
  try {
    await report(failure, source)
  } catch {
    // The app's writer logs its own failure by name; nothing more to say here.
  }
}

export const ERROR_RETENTION_DAYS = 90

const truncateToHour = (d: Date) => new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000)

/**
 * One occurrence. A repeat in the same (hour, source, kind) increments `count`, so a flood is one
 * row an hour; the first occurrence of an hour also deletes rows older than 90 days, which keeps
 * the table bounded without a cron. There is no message parameter: a driver error's message
 * carries every bound parameter, and a کد ملی and a phone leaked that way once.
 */
export async function recordError(
  db: Db,
  e: { source: string; kind: string; digest?: string | null },
  now: Date,
): Promise<void> {
  const hour = truncateToHour(now)
  const source = e.source.slice(0, 120)
  const kind = e.kind.slice(0, 60)
  const lastDigest = e.digest ? e.digest.slice(0, 64) : null
  const [row] = await db
    .insert(errorLog)
    .values({ hour, source, kind, count: 1, firstAt: now, lastAt: now, lastDigest })
    .onConflictDoUpdate({
      target: [errorLog.hour, errorLog.source, errorLog.kind],
      set: { count: sql`${errorLog.count} + 1`, lastAt: now, lastDigest },
    })
    .returning({ count: errorLog.count })
  if (row?.count === 1) {
    await db.delete(errorLog).where(lt(errorLog.hour, new Date(hour.getTime() - ERROR_RETENTION_DAYS * 86_400_000)))
  }
}

export type ErrorRow = { hour: Date; source: string; kind: string; count: number; lastAt: Date }

/** «خطاها»: every row from the hour `since` falls in, newest hour first. */
export async function listErrors(db: Db, since: Date): Promise<ErrorRow[]> {
  return db
    .select({ hour: errorLog.hour, source: errorLog.source, kind: errorLog.kind, count: errorLog.count, lastAt: errorLog.lastAt })
    .from(errorLog)
    .where(gte(errorLog.hour, truncateToHour(since)))
    .orderBy(desc(errorLog.hour), desc(errorLog.lastAt))
}

/** The number beside «خطاها» in the nav: occurrences from the hour `since` falls in. */
export async function countErrorsSince(db: Db, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`coalesce(sum(${errorLog.count}), 0)`.mapWith(Number) })
    .from(errorLog)
    .where(gte(errorLog.hour, truncateToHour(since)))
  return row?.n ?? 0
}
