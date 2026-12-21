import { and, count, eq, gt, gte, inArray, lt } from 'drizzle-orm'
import { ACTIVE_STATUSES, appointments } from '../schema'
import type { Db } from '../types'
import { pgErrorInfo, sanitisePgError, RepoError, type PgErrorRule } from './pg-error'

export type Appointment = typeof appointments.$inferSelect

export type AppointmentInput = {
  contactId: string
  serviceId: string
  staffId: string
  startsAt: Date
  endsAt: Date
  blocksFrom: Date
  blocksUntil: Date
  status: Appointment['status']
  priceToman: number
  source?: string
  /** Injected by callers that need a frozen clock; the column defaults to now(). */
  createdAt?: Date
}

/** The message the patient reads when the calendar refused the slot. */
export const SLOT_TAKEN_MESSAGE = 'این زمان هم‌اکنون رزرو شد؛ لطفاً زمان دیگری انتخاب کنید'

/**
 * The exclusion constraint said no. A `RepoError` so it renders like any other
 * refusal, and its own class so `book.ts` can tell "the slot went" (drop back
 * to step ۲, keep the date, keep the OTP challenge) from every other failure.
 */
export class SlotTakenError extends RepoError {}

const APPOINTMENT_ERROR_RULES: PgErrorRule[] = [
  { code: '23503', message: 'خدمت یا پزشک مورد نظر یافت نشد' },
  { code: '23514', message: 'زمان نوبت معتبر نیست' },
]

/**
 * The one insert. A `23P01` on `appointments_no_overlap` is the race this
 * table exists to lose gracefully; everything else goes through the shared
 * sanitiser. Neither path lets the driver's `.detail` — which quotes both
 * ranges and the staff id — reach a caller.
 */
export async function createAppointment(db: Db, input: AppointmentInput): Promise<Appointment> {
  try {
    const [row] = await db.insert(appointments).values(input).returning()
    return row
  } catch (err: unknown) {
    const { code, constraint } = pgErrorInfo(err)
    if (code === '23P01' && constraint === 'appointments_no_overlap') {
      throw new SlotTakenError(SLOT_TAKEN_MESSAGE)
    }
    sanitisePgError(err, APPOINTMENT_ERROR_RULES, 'ثبت نوبت انجام نشد')
  }
}

/**
 * Active appointments of one doctor whose blocking range overlaps `[from, to)`.
 * Half-open on both sides, matching the constraint and the slot engine.
 */
export async function listBlocking(db: Db, staffId: string, from: Date, to: Date) {
  return db
    .select({ blocksFrom: appointments.blocksFrom, blocksUntil: appointments.blocksUntil })
    .from(appointments)
    .where(and(
      eq(appointments.staffId, staffId),
      inArray(appointments.status, [...ACTIVE_STATUSES]),
      lt(appointments.blocksFrom, to),
      gt(appointments.blocksUntil, from),
    ))
}

/**
 * Rows this contact created at or after `since`, whatever became of them. A
 * cancel-and-rebook loop must not reset the cooldown, so status is ignored.
 */
export async function countBookedSince(db: Db, contactId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(appointments)
    .where(and(eq(appointments.contactId, contactId), gte(appointments.createdAt, since)))
  return Number(row?.n ?? 0)
}

/**
 * Active appointments this contact holds that start after `from` — the number
 * the active cap compares against. With `serviceId`, only that service's.
 */
export async function countActiveFuture(
  db: Db,
  contactId: string,
  from: Date,
  serviceId?: string,
): Promise<number> {
  const conditions = [
    eq(appointments.contactId, contactId),
    inArray(appointments.status, [...ACTIVE_STATUSES]),
    gt(appointments.startsAt, from),
  ]
  if (serviceId) conditions.push(eq(appointments.serviceId, serviceId))
  const [row] = await db.select({ n: count() }).from(appointments).where(and(...conditions))
  return Number(row?.n ?? 0)
}
