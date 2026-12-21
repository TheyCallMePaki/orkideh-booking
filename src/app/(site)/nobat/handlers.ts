import { FormError, requireUuid } from '@/lib/admin-forms'
import type { Db } from '@/modules/booking/types'
import type { Notifier } from '@/modules/booking/notify'
import { getBusiness } from '@/modules/booking/repo/business'
import { serviceBySlug } from '@/modules/booking/repo/services'
import { availableDays, availableSlots, type DayAvailability } from '@/modules/booking/availability'
import { requestOtp } from '@/modules/booking/otp/challenge'
import type { ReportFailure } from '@/modules/booking/repo/error-log'
import { confirmBooking, type BookingOutcome } from '@/modules/booking/book'
import {
  parseChallengeId, parseCode, parseDay, parseDays, parseName, parsePhoneInput, parseSlug, parseStartMinutes,
} from './parse'

const SERVICE_GONE = 'این خدمت در حال حاضر در دسترس نیست'
const STAFF_GONE = 'پزشک مورد نظر یافت نشد'

/** The slug is the only key the public ever holds. Unknown and archived are one refusal. */
async function resolveService(db: Db, rawSlug: unknown) {
  const service = await serviceBySlug(db, parseSlug(rawSlug))
  if (!service) throw new FormError(SERVICE_GONE)
  return service
}

export async function serviceExistsWith(db: Db, rawSlug: unknown): Promise<boolean> {
  try {
    return (await serviceBySlug(db, parseSlug(rawSlug))) !== null
  } catch (e) {
    if (e instanceof FormError) return false
    throw e
  }
}

export async function loadDaysWith(
  db: Db,
  input: { slug: unknown; staffId: unknown; from: unknown; days: unknown },
  now: Date = new Date(),
): Promise<DayAvailability[]> {
  const service = await resolveService(db, input.slug)
  const staffId = requireUuid(input.staffId, STAFF_GONE)
  return availableDays(db, { serviceId: service.id, staffId, from: parseDay(input.from), days: parseDays(input.days) }, now)
}

export async function loadSlotsWith(
  db: Db,
  input: { slug: unknown; staffId: unknown; day: unknown },
  now: Date = new Date(),
): Promise<number[]> {
  const service = await resolveService(db, input.slug)
  const staffId = requireUuid(input.staffId, STAFF_GONE)
  return availableSlots(db, { serviceId: service.id, staffId, day: parseDay(input.day) }, now)
}

export async function sendCodeWith(
  db: Db,
  notifier: Notifier,
  input: { phone: unknown },
  now: Date = new Date(),
  report?: ReportFailure,
): Promise<{ challengeId: string; expiresInSeconds: number }> {
  const phone = parsePhoneInput(input.phone)
  const business = await getBusiness(db)
  const r = await requestOtp(db, { notifier, settings: business.settings, tz: business.timezone, report }, phone, now)
  return { challengeId: r.challengeId, expiresInSeconds: business.settings.otpTtlMinutes * 60 }
}

/**
 * What the client is told about a booking. The module's `BookingOutcome`
 * carries the appointment id and the phone on `booked`; the flow needs
 * neither, so they stop here and never travel over the wire.
 */
export type PublicBookingOutcome = Exclude<BookingOutcome, { kind: 'booked' }> | { kind: 'booked' }

export async function bookWith(
  db: Db,
  notifier: Notifier,
  input: {
    slug: unknown; staffId: unknown; day: unknown; startMinutes: unknown
    challengeId: unknown; code: unknown; name?: unknown
  },
  now: Date = new Date(),
): Promise<PublicBookingOutcome> {
  const service = await resolveService(db, input.slug)
  const out = await confirmBooking(db, { notifier }, {
    challengeId: parseChallengeId(input.challengeId),
    code: parseCode(input.code),
    serviceId: service.id,
    staffId: requireUuid(input.staffId, STAFF_GONE),
    day: parseDay(input.day),
    startMinutes: parseStartMinutes(input.startMinutes),
    name: parseName(input.name),
  }, now)
  return out.kind === 'booked' ? { kind: 'booked' } : out
}
