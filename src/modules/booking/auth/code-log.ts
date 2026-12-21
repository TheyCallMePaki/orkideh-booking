import { and, count, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm'
import { adminCodeRequests, adminUsers } from '../schema'
import type { Db } from '../types'
import { startOfBusinessDay } from '../otp/challenge'
import { ADMIN_LIMITS } from './limits'

/**
 * The log's advisory-lock key. A literal, so it never meets a per-phone `<phone>:<purpose>` key (a
 * normalised phone is `+<digits>`) or `otp-daily:<purpose>`. It is the first statement of the
 * log's own short transaction and no other lock is held with it, so it adds no lock-order edge.
 */
const LOG_LOCK = 'admin-code-log'
const DAY_MS = 86_400_000

/**
 * One code request from a browser the panel does not know (spec 4b §3.1, §4.3). Repeats of one
 * number and IP in a Tehran business day add to one row. Once a day holds `codeLogRowsPerDay`
 * rows, every further new pair that day is only counted, in the one row with no number and no IP,
 * so a flood of made-up numbers costs one row. Every call first deletes rows older than 30 days,
 * whichever way it then writes (4b review M3: a prune on new rows only kept a stranger's number past
 * the 30 days whenever nobody new asked). With no call at all nothing prunes; the phase 4 purge
 * covers that. The bound is exact because every writer holds `LOG_LOCK`: under READ COMMITTED a
 * count read without it lets two writers both see 499.
 */
export async function logCodeRequest(
  db: Db,
  e: { phone: string; ip: string | null; adminUserId: string | null },
  now: Date,
  tz: string,
): Promise<void> {
  const day = startOfBusinessDay(now, tz)
  const sameIp = e.ip === null ? isNull(adminCodeRequests.ip) : eq(adminCodeRequests.ip, e.ip)
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${LOG_LOCK}::text, 0))`)
    await tx
      .delete(adminCodeRequests)
      .where(lt(adminCodeRequests.day, new Date(day.getTime() - ADMIN_LIMITS.codeLogRetentionDays * DAY_MS)))
    const bumped = await tx
      .update(adminCodeRequests)
      .set({ count: sql`${adminCodeRequests.count} + 1`, lastAt: now })
      .where(and(eq(adminCodeRequests.day, day), eq(adminCodeRequests.phone, e.phone), sameIp))
      .returning({ id: adminCodeRequests.id })
    if (bumped.length > 0) return
    const [today] = await tx.select({ n: count() }).from(adminCodeRequests).where(eq(adminCodeRequests.day, day))
    if (Number(today?.n ?? 0) >= ADMIN_LIMITS.codeLogRowsPerDay) {
      // NULLS NOT DISTINCT (migration 0014) makes (day, null, null) one key, so this is one row a day.
      await tx
        .insert(adminCodeRequests)
        .values({ day, phone: null, ip: null, adminUserId: null, count: 1, firstAt: now, lastAt: now })
        .onConflictDoUpdate({
          target: [adminCodeRequests.day, adminCodeRequests.phone, adminCodeRequests.ip],
          set: { count: sql`${adminCodeRequests.count} + 1`, lastAt: now },
        })
      return
    }
    await tx
      .insert(adminCodeRequests)
      .values({ day, phone: e.phone, ip: e.ip, adminUserId: e.adminUserId, count: 1, firstAt: now, lastAt: now })
  })
}

export type CodeRequestRow = {
  day: Date
  /** Null only on a day's counted-only row. */
  phone: string | null
  ip: string | null
  /** The staff member the number belongs to (removed staff keep their name); null for any other number. */
  name: string | null
  count: number
  lastAt: Date
}

/**
 * «ورودها»'s third section (spec 4b §5): every row from the business day `since` falls in, newest
 * day first; inside a day, the rows by their last request, newest first, and the counted-only row
 * last.
 */
export async function codeRequestLog(db: Db, since: Date, tz: string): Promise<CodeRequestRow[]> {
  return db
    .select({
      day: adminCodeRequests.day,
      phone: adminCodeRequests.phone,
      ip: adminCodeRequests.ip,
      name: adminUsers.name,
      count: adminCodeRequests.count,
      lastAt: adminCodeRequests.lastAt,
    })
    .from(adminCodeRequests)
    .leftJoin(adminUsers, eq(adminUsers.id, adminCodeRequests.adminUserId))
    .where(gte(adminCodeRequests.day, startOfBusinessDay(since, tz)))
    .orderBy(desc(adminCodeRequests.day), sql`${adminCodeRequests.phone} IS NULL`, desc(adminCodeRequests.lastAt))
}
