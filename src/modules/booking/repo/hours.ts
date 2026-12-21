import { and, asc, eq, gt, lt } from 'drizzle-orm'
import { breaks, timeOff, workingHours } from '../schema'
import { parseHm } from '../time/clock'
import { WEEKDAY_LABELS } from '../time/weekday'
import type { Db } from '../types'
import { sanitisePgError, RepoError, type PgErrorRule } from './pg-error'

export type ShiftInput = { weekday: number; start: string; end: string }

/**
 * Every error out of a weekly-set replace or a time-off insert below is
 * replaced with a clean Persian `Error`, via the shared `sanitisePgError`
 * dispatch (see `pg-error.ts`) — the raw driver error's `.message` bakes in
 * the full query text and must never reach a caller or a log. `23514` covers
 * every CHECK on these tables (ordering, bounds, weekday range) with one
 * message; the ordering case is already caught earlier, in the admin form
 * parser, so this is the backstop for a caller that skips the parser.
 */
const HOURS_ERROR_RULES: PgErrorRule[] = [
  { code: '23503', message: 'پرسنل پیدا نشد' },
  { code: '23514', message: 'پایان شیفت باید بعد از شروع آن باشد' },
]

/**
 * Rejects two shifts that overlap on the same weekday.
 *
 * A CHECK constraint cannot see sibling rows and an EXCLUDE constraint on
 * (staff, weekday, int range) would need btree_gist, which PGlite does not ship.
 * Validating here is honest about that: the write path is a single transaction
 * that replaces the whole week, so there is no concurrent insert to lose to.
 */
function assertNoOverlap(rows: ShiftInput[]) {
  const byDay = new Map<number, Array<[number, number]>>()
  for (const r of rows) {
    const span: [number, number] = [parseHm(r.start), parseHm(r.end)]
    const day = byDay.get(r.weekday) ?? []
    for (const [s, e] of day) {
      if (span[0] < e && s < span[1]) {
        const label = WEEKDAY_LABELS[r.weekday] ?? r.weekday
        throw new RepoError(`شیفت‌های روز ${label} با هم تداخل دارن: ${r.start} تا ${r.end}`)
      }
    }
    day.push(span)
    byDay.set(r.weekday, day)
  }
}

/** The two weekly-template tables: same column shape, different table. */
type WeeklySetTable = typeof workingHours | typeof breaks

/**
 * Validates, then replaces a staff member's entire week for one table
 * (`workingHours` or `breaks`) inside a single transaction: delete then insert.
 */
async function replaceWeeklySet(
  db: Db,
  table: WeeklySetTable,
  staffId: string,
  rows: ShiftInput[],
) {
  assertNoOverlap(rows)
  const values = rows.map((r) => ({
    staffId,
    weekday: r.weekday,
    startMinutes: parseHm(r.start),
    endMinutes: parseHm(r.end),
  }))
  try {
    await db.transaction(async (tx) => {
      await tx.delete(table).where(eq(table.staffId, staffId))
      if (values.length) await tx.insert(table).values(values)
    })
  } catch (err: unknown) {
    sanitisePgError(err, HOURS_ERROR_RULES, 'ذخیره‌ی ساعات کاری انجام نشد')
  }
}

/** Lists one staff member's rows in one weekly-template table, ordered by weekday then start. */
async function listWeeklySet(db: Db, table: WeeklySetTable, staffId: string) {
  return db
    .select()
    .from(table)
    .where(eq(table.staffId, staffId))
    .orderBy(asc(table.weekday), asc(table.startMinutes))
}

/** Replaces the entire weekly template. The admin screen always posts the full week. */
export async function setWeeklyHours(db: Db, staffId: string, rows: ShiftInput[]) {
  await replaceWeeklySet(db, workingHours, staffId, rows)
}

export async function getWeeklyHours(db: Db, staffId: string) {
  return listWeeklySet(db, workingHours, staffId)
}

export async function setBreaks(db: Db, staffId: string, rows: ShiftInput[]) {
  await replaceWeeklySet(db, breaks, staffId, rows)
}

export async function getBreaks(db: Db, staffId: string) {
  return listWeeklySet(db, breaks, staffId)
}

export async function addTimeOff(
  db: Db,
  input: { staffId: string; startsAt: Date; endsAt: Date; reason?: string },
) {
  try {
    const [row] = await db.insert(timeOff).values(input).returning()
    return row
  } catch (err: unknown) {
    sanitisePgError(err, HOURS_ERROR_RULES, 'ذخیره‌ی ساعات کاری انجام نشد')
  }
}

/** Half-open overlap test: an entry counts if it starts before `to` and ends after `from`. */
export async function listTimeOff(
  db: Db,
  staffId: string,
  range?: { from: Date; to: Date },
) {
  const where = range
    ? and(
        eq(timeOff.staffId, staffId),
        lt(timeOff.startsAt, range.to),
        gt(timeOff.endsAt, range.from),
      )
    : eq(timeOff.staffId, staffId)
  return db.select().from(timeOff).where(where).orderBy(asc(timeOff.startsAt))
}

export async function removeTimeOff(db: Db, id: string) {
  await db.delete(timeOff).where(eq(timeOff.id, id))
}
