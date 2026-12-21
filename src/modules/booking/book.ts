import { sql } from 'drizzle-orm'
import { getBusiness } from './repo/business'
import { serviceById } from './repo/services'
import { staffForService } from './repo/staff'
import { findContactByPhone, upsertContact } from './repo/contacts'
import {
  countActiveFuture, countBookedSince, createAppointment, SlotTakenError,
} from './repo/appointments'
import { peekChallenge, verifyOtpInTx } from './otp/challenge'
import { availableSlots } from './availability'
import { formatHm, zonedTimeToUtc } from './time/clock'
import { formatJalali, jalaliToISO, type JalaliDay } from './lib/jalali'
import { RepoError } from './repo/pg-error'
import type { Notifier } from './notify/types'
import type { Db } from './types'

/**
 * Matches `contacts.name varchar(120)` (schema.ts). Checked against the
 * trimmed value — the same transform `upsertContact` applies before storing
 * it — so a name padded with whitespace is judged by what actually lands in
 * the column, not by the raw form value.
 */
const NAME_MAX_LENGTH = 120

/**
 * The advisory-lock namespace for the per-phone booking limits below,
 * distinct from `otp/challenge.ts`'s `'booking'` (used for the OTP-request
 * cooldown) so a booking write in flight for one phone never blocks an OTP
 * request for that same phone, or vice versa.
 */
const BOOKING_LOCK_PURPOSE = 'booking-write'

export type BookingInput = {
  challengeId: string
  code: string
  serviceId: string
  staffId: string
  day: JalaliDay
  startMinutes: number
  name?: string
}

export type BookingOutcome =
  | { kind: 'booked'; appointmentId: string; startsAt: Date; phone: string }
  | { kind: 'wrong_code' }
  | { kind: 'code_expired' }
  | { kind: 'slot_taken' }
  | { kind: 'refused'; message: string }

const refused = (message: string): BookingOutcome => ({ kind: 'refused', message })

/**
 * A per-phone limit said no, after the code had already verified. Thrown
 * out of the transaction so the code's consumption rolls back with it —
 * the same mechanism as `SlotTakenError` — and turned back into a plain
 * `refused` outcome by the catch below. `RepoError` sets `name`.
 */
export class LimitRefusedError extends RepoError {}

/**
 * The one way an appointment comes into existence from the public site.
 *
 * Everything the client sent is re-derived or refused: the service must be
 * active, the doctor must perform it, the start must be in the freshly
 * computed slot list for that day (module hard rule 3), the phone is read
 * off the OTP challenge and never off the form, and the price is the
 * service's, now.
 *
 * Inside the transaction the order is deliberate — see the plan's Task 7.
 * The code is verified BEFORE the per-phone limits are counted: a
 * `challengeId` is all a caller needs to reach this function, and anyone
 * can request one for any number, so nothing about that phone — not even
 * which limit it is inside — may be said until the code proves the caller
 * holds the phone. A wrong code returns early, committing the attempt
 * increment (load-bearing — see CONTEXT.md). Two things throw out of the
 * transaction: `SlotTakenError` (the exclusion constraint refused the
 * insert) and `LimitRefusedError` (a per-phone limit refused, after the
 * code was consumed). Either way the rollback un-consumes the code, and
 * the patient is left holding one that still works.
 *
 * The confirmation SMS is sent after the commit and its failure is logged,
 * not propagated: a booking that exists must not be reported as one that
 * does not because a provider hiccupped.
 *
 * `challengeId`, `serviceId` and `staffId` must already be well-formed
 * uuids by the time they reach here — same precondition as
 * `verifyOtpInTx`'s `challengeId` — the action boundary checks that with
 * `requireUuid` before calling in; a malformed one here is a Postgres
 * `22P02`, not a `BookingOutcome`.
 */
export async function confirmBooking(
  db: Db,
  deps: { notifier: Notifier },
  input: BookingInput,
  now: Date = new Date(),
): Promise<BookingOutcome> {
  if (input.name != null && input.name.trim().length > NAME_MAX_LENGTH) {
    return refused('نام طولانی‌تر از حد مجاز است')
  }

  const business = await getBusiness(db)
  const s = business.settings
  const tz = business.timezone

  const service = await serviceById(db, input.serviceId)
  if (!service) return refused('این خدمت در حال حاضر در دسترس نیست')
  const doctor = (await staffForService(db, service.id)).find((d) => d.id === input.staffId)
  if (!doctor) return refused('این پزشک این خدمت را ارائه نمی‌دهد')

  const slots = await availableSlots(db, { serviceId: service.id, staffId: doctor.id, day: input.day }, now)
  if (!slots.includes(input.startMinutes)) return { kind: 'slot_taken' }

  const startsAt = zonedTimeToUtc(jalaliToISO(input.day), input.startMinutes, tz)
  const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000)
  const blocksFrom = new Date(startsAt.getTime() - service.bufferBeforeMinutes * 60_000)
  const blocksUntil = new Date(endsAt.getTime() + service.bufferAfterMinutes * 60_000)

  let outcome: BookingOutcome
  try {
    outcome = await db.transaction(async (tx): Promise<BookingOutcome> => {
      const live = await peekChallenge(tx, input.challengeId, s.otpMaxAttempts, now, 'booking')
      if (!live) return { kind: 'code_expired' }

      // Serialises the limit checks below against a concurrent confirmBooking
      // for this same phone — the identical TOCTOU `challenge.ts`'s
      // `requestOtp` guards against, here because up to `otpMaxAttempts`
      // codes can be live for one phone at once, so several confirmBooking
      // calls can race the counts under `maxActivePerPhone` simultaneously.
      // Held for the transaction and released automatically at commit or
      // rollback. Bound as a parameter, never interpolated. Keyed on the
      // peeked phone — a lock, not a disclosure — so it is taken before the
      // verify and stays held across the counts.
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtextextended(${live.phone}::text || ':' || ${BOOKING_LOCK_PURPOSE}::text, 0))
      `)

      // `return`, never `throw`: a committed attempt increment is the only
      // thing that makes the guess cap real.
      const verified = await verifyOtpInTx(tx, { challengeId: input.challengeId, code: input.code, maxAttempts: s.otpMaxAttempts, purpose: 'booking' }, now)
      if (!verified.ok) return { kind: verified.reason === 'wrong' ? 'wrong_code' : 'code_expired' }

      // From here the code is consumed; every refusal below throws so the
      // rollback hands it back.
      const existing = await findContactByPhone(tx, verified.phone)
      if (existing) {
        const since = new Date(now.getTime() - s.bookingCooldownMinutes * 60_000)
        if (s.bookingCooldownMinutes > 0 && (await countBookedSince(tx, existing.id, since)) > 0) {
          throw new LimitRefusedError(`در هر ${s.bookingCooldownMinutes} دقیقه تنها یک نوبت قابل ثبت است؛ لطفاً کمی بعد دوباره تلاش کنید`)
        }
        if ((await countActiveFuture(tx, existing.id, now)) >= s.maxActivePerPhone) {
          throw new LimitRefusedError('با این شماره امکان ثبت نوبت فعال بیشتری وجود ندارد. برای تغییر نوبت‌های خود لطفاً با کلینیک تماس بگیرید')
        }
        if (
          service.maxActivePerPhone != null &&
          (await countActiveFuture(tx, existing.id, now, service.id)) >= service.maxActivePerPhone
        ) {
          throw new LimitRefusedError('برای این خدمت هم‌اکنون نوبت فعالی دارید. برای تغییر آن لطفاً با کلینیک تماس بگیرید')
        }
      }

      const contact = await upsertContact(tx, { phone: verified.phone, name: input.name })
      const row = await createAppointment(tx, {
        contactId: contact.id,
        serviceId: service.id,
        staffId: doctor.id,
        startsAt, endsAt, blocksFrom, blocksUntil,
        status: 'confirmed',
        priceToman: service.priceToman,
        source: 'site',
        createdAt: now,
      })
      return { kind: 'booked', appointmentId: row.id, startsAt, phone: verified.phone }
    })
  } catch (err: unknown) {
    if (err instanceof SlotTakenError) return { kind: 'slot_taken' }
    if (err instanceof LimitRefusedError) return refused(err.message)
    throw err
  }

  if (outcome.kind === 'booked') {
    try {
      await deps.notifier.send({
        to: outcome.phone,
        kind: 'booking_confirmed',
        params: {
          date: formatJalali(input.day),
          time: formatHm(input.startMinutes),
          service: service.name,
          staff: doctor.name,
        },
      })
    } catch (err: unknown) {
      // Never the phone, never the message — a provider error can quote its request.
      console.error('[booking] confirmation SMS failed', { name: err instanceof Error ? err.name : typeof err })
    }
  }
  return outcome
}
