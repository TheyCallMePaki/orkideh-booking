import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { createTestDb } from '@/db/__tests__/testDb'
import { RecordingNotifier } from '@/modules/booking/notify'
import { DEFAULT_SETTINGS } from '@/modules/booking/config'
import { createService, archiveService, updateService } from '@/modules/booking/repo/services'
import { createStaff, setStaffServices } from '@/modules/booking/repo/staff'
import { setWeeklyHours } from '@/modules/booking/repo/hours'
import { updateSettings } from '@/modules/booking/repo/business'
import { findContactByPhone, upsertContact } from '@/modules/booking/repo/contacts'
import { createAppointment, countActiveFuture } from '@/modules/booking/repo/appointments'
import { requestOtp, peekChallenge, firstRow } from '@/modules/booking/otp/challenge'
import { confirmBooking } from '@/modules/booking/book'
import * as availability from '@/modules/booking/availability'
import { zonedTimeToUtc } from '@/modules/booking/time/clock'

// The slot-taken race cannot be produced by ordering calls: the availability
// check runs before the insert and would already see the earlier booking. So
// the check is bypassed once, and the exclusion constraint has to be what
// refuses the insert — which is the case this test exists to prove.
vi.mock('@/modules/booking/availability', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/modules/booking/availability')>()
  return { ...mod, availableSlots: vi.fn(mod.availableSlots) }
})

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const TZ = 'Asia/Tehran'
const H = (h: number, m = 0) => h * 60 + m
const SUN = { jy: 1405, jm: 6, jd: 22 }   // 2026-09-13
const MON = { jy: 1405, jm: 6, jd: 23 }
const NOW = zonedTimeToUtc('2026-09-12', H(8), TZ)
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

async function clinic() {
  const service = await createService(ctx.db, { name: 'مشاوره', slug: 'moshavere', durationMinutes: 30, priceToman: 500_000, bufferAfterMinutes: 15 })
  const doctor = await createStaff(ctx.db, { name: 'دکتر الف' })
  await setStaffServices(ctx.db, doctor.id, [service.id])
  await setWeeklyHours(ctx.db, doctor.id, [6, 0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '12:00' })))
  return { service, doctor }
}

async function code(phone = '09121234567', now = NOW) {
  const notifier = new RecordingNotifier()
  const r = await requestOtp(ctx.db, { notifier, settings: { ...DEFAULT_SETTINGS, otpCooldownSeconds: 0 }, tz: TZ }, phone, now)
  return { challengeId: r.challengeId, code: notifier.sent[0].params.code }
}

function input(c: { challengeId: string; code: string }, f: { service: { id: string }; doctor: { id: string } }, over: Partial<Parameters<typeof confirmBooking>[2]> = {}) {
  return { ...c, serviceId: f.service.id, staffId: f.doctor.id, day: SUN, startMinutes: H(10), name: 'مریم', ...over }
}

describe('confirmBooking', () => {
  it('books the slot for the phone the code was sent to, at the service price, and sends the confirmation', async () => {
    const f = await clinic()
    const notifier = new RecordingNotifier()
    const out = await confirmBooking(ctx.db, { notifier }, input(await code(), f), NOW)
    expect(out.kind).toBe('booked')
    if (out.kind !== 'booked') return
    expect(out.phone).toBe('+989121234567')
    expect(out.startsAt).toEqual(zonedTimeToUtc('2026-09-13', H(10), TZ))

    const contact = await findContactByPhone(ctx.db, '09121234567')
    expect(contact).toMatchObject({ name: 'مریم' })
    expect(await countActiveFuture(ctx.db, contact!.id, NOW)).toBe(1)

    expect(notifier.sent).toHaveLength(1)
    expect(notifier.sent[0]).toMatchObject({
      to: '+989121234567', kind: 'booking_confirmed',
      params: { date: '1405/06/22', time: '10:00', service: 'مشاوره', staff: 'دکتر الف' },
    })
  })

  // NOT a test that confirmBooking reads the price inside the transaction —
  // it doesn't: serviceById runs once, before db.transaction, so there is
  // nothing to race here regardless of when updateService runs relative to
  // it. What this actually guards: price_toman is a plain column written at
  // insert time, per schema.ts's own comment ("the price at booking time.
  // Prices change; a quote does not") — a later service price change must
  // never retroactively alter an appointment already on the books, which
  // would happen if price were ever turned into a live join or a recomputed
  // read instead of a stored value.
  it('keeps the appointment price fixed against a later change to the service price', async () => {
    const f = await clinic()
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), NOW)
    expect(out.kind).toBe('booked')
    if (out.kind !== 'booked') return
    await updateService(ctx.db, f.service.id, { priceToman: 999 })
    const rows = await ctx.db.execute(
      sql`select price_toman from appointments where id = ${out.appointmentId} order by created_at desc limit 1`,
    )
    const row = firstRow<{ price_toman: number }>(rows)
    expect(Number(row?.price_toman)).toBe(500_000)
  })

  it('refuses a wrong code, writes nothing, and leaves the challenge usable', async () => {
    const f = await clinic()
    const c = await code()
    const wrong = c.code === '000000' ? '000001' : '000000'
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input({ ...c, code: wrong }, f), NOW)
    expect(out).toEqual({ kind: 'wrong_code' })
    expect(await findContactByPhone(ctx.db, '09121234567')).toBeNull()
    const retry = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(c, f), NOW)
    expect(retry.kind).toBe('booked')
  })

  it('reports an expired code', async () => {
    const f = await clinic()
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), at(6))
    expect(out).toEqual({ kind: 'code_expired' })
  })

  it('never trusts the start the client sent — a time outside the day\'s slots is slot_taken and nothing is written', async () => {
    const f = await clinic()
    const c = await code()
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(c, f, { startMinutes: H(8) }), NOW)
    expect(out).toEqual({ kind: 'slot_taken' })
    expect(await findContactByPhone(ctx.db, '09121234567')).toBeNull()
    // The challenge was not consumed: the same code books a real slot.
    expect(await peekChallenge(ctx.db, c.challengeId, DEFAULT_SETTINGS.otpMaxAttempts, NOW, 'booking')).not.toBeNull()
  })

  it('lets the exclusion constraint refuse a race, rolls the verification back, and keeps the challenge', async () => {
    const f = await clinic()
    const other = await upsertContact(ctx.db, { phone: '09129999999' })
    const startsAt = zonedTimeToUtc('2026-09-13', H(10), TZ)
    await createAppointment(ctx.db, {
      contactId: other.id, serviceId: f.service.id, staffId: f.doctor.id,
      startsAt, endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      blocksFrom: startsAt, blocksUntil: new Date(startsAt.getTime() + 45 * 60_000),
      status: 'confirmed', priceToman: 500_000,
    })
    // Pretend the availability check ran before the other booking landed.
    vi.mocked(availability.availableSlots).mockResolvedValueOnce([H(10)])

    const c = await code()
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(c, f), NOW)
    expect(out).toEqual({ kind: 'slot_taken' })
    expect(await peekChallenge(ctx.db, c.challengeId, DEFAULT_SETTINGS.otpMaxAttempts, NOW, 'booking')).not.toBeNull()
    // …and the same code then books the next free slot.
    const retry = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(c, f, { startMinutes: H(11) }), NOW)
    expect(retry.kind).toBe('booked')
  })

  it('applies the per-phone cooldown, keyed on the verified phone', async () => {
    const f = await clinic()
    const first = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), NOW)
    expect(first.kind).toBe('booked')
    const soon = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code('09121234567', at(5)), f, { day: MON }), at(5))
    expect(soon.kind).toBe('refused')
    if (soon.kind === 'refused') expect(soon.message).toContain('30 دقیقه')
    const later = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code('09121234567', at(31)), f, { day: MON }), at(31))
    expect(later.kind).toBe('booked')
  })

  it('applies the business-wide active cap', async () => {
    const f = await clinic()
    await updateSettings(ctx.db, { maxActivePerPhone: 1, bookingCooldownMinutes: 0 })
    expect((await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), NOW)).kind).toBe('booked')
    const second = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f, { day: MON }), NOW)
    expect(second.kind).toBe('refused')
  })

  it('applies the per-service cap without touching other services', async () => {
    const f = await clinic()
    await updateSettings(ctx.db, { bookingCooldownMinutes: 0 })
    await updateService(ctx.db, f.service.id, { maxActivePerPhone: 1 })
    const laser = await createService(ctx.db, { name: 'لیزر', slug: 'laser', durationMinutes: 30, priceToman: 900_000 })
    await setStaffServices(ctx.db, f.doctor.id, [f.service.id, laser.id])

    expect((await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), NOW)).kind).toBe('booked')
    const again = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f, { day: MON }), NOW)
    expect(again.kind).toBe('refused')
    const other = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), { service: laser, doctor: f.doctor }, { day: MON }), NOW)
    expect(other.kind).toBe('booked')
  })

  // The code is verified — and consumed — before the limit checks run, so a
  // refusal has to roll the transaction back to hand the code back. Same
  // mechanism as the slot-taken path: a thrown LimitRefusedError, caught
  // outside the transaction and turned back into a `refused` outcome.
  it('a limit refusal leaves the code usable', async () => {
    const f = await clinic()
    await updateSettings(ctx.db, { bookingCooldownMinutes: 0 })
    await updateService(ctx.db, f.service.id, { maxActivePerPhone: 1 })
    await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), NOW)
    const c = await code()
    const refused = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(c, f, { day: MON }), NOW)
    expect(refused.kind).toBe('refused')
    expect(await peekChallenge(ctx.db, c.challengeId, DEFAULT_SETTINGS.otpMaxAttempts, NOW, 'booking')).not.toBeNull()
  })

  // Anyone who can call sendCode for a victim's number holds a real
  // challengeId for it. If the limit checks ran before the code was
  // verified, calling book with any wrong code would read back «کد اشتباهه»
  // vs the cooldown line vs the cap line — booking state about a phone the
  // caller does not own. A wrong code must answer wrong_code, whatever the
  // phone's limits say, and the attempt must still count.
  it('answers wrong_code, never a limit refusal, for a wrong code on a phone inside the cooldown', async () => {
    const f = await clinic()
    const first = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), NOW)
    expect(first.kind).toBe('booked')
    const c = await code('09121234567', at(5))
    const wrong = c.code === '000000' ? '000001' : '000000'
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input({ ...c, code: wrong }, f, { day: MON }), at(5))
    expect(out).toEqual({ kind: 'wrong_code' })

    const rows = await ctx.db.execute(
      sql`select attempts from otp_challenges where id = ${c.challengeId}`,
    )
    const row = firstRow<{ attempts: number }>(rows)
    expect(Number(row?.attempts)).toBe(1)
  })

  it('refuses an archived service and a doctor who does not perform it', async () => {
    const f = await clinic()
    const stranger = await createStaff(ctx.db, { name: 'دکتر ب' })
    const wrongDoctor = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), { service: f.service, doctor: stranger }), NOW)
    expect(wrongDoctor.kind).toBe('refused')
    await archiveService(ctx.db, f.service.id)
    const gone = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(await code(), f), NOW)
    expect(gone.kind).toBe('refused')
  })

  it('keeps the booking when the confirmation SMS fails', async () => {
    const f = await clinic()
    const notifier = { send: async () => { throw new Error('provider down') } }
    const out = await confirmBooking(ctx.db, { notifier }, input(await code(), f), NOW)
    expect(out.kind).toBe('booked')
    const contact = await findContactByPhone(ctx.db, '09121234567')
    expect(await countActiveFuture(ctx.db, contact!.id, NOW)).toBe(1)
  })

  // Pins the load-bearing "return, never throw" in the wrong-code branch of
  // the transaction callback: verifyOtpInTx increments attempts, and only a
  // committed increment makes the 5-guess cap real. If that return were ever
  // turned into a throw, the transaction would roll back, the increment
  // would vanish, and this test would catch it — attempts would stay 0.
  it('persists the attempt count after a wrong code, across a fresh read', async () => {
    const f = await clinic()
    const c = await code()
    const wrong = c.code === '000000' ? '000001' : '000000'
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input({ ...c, code: wrong }, f), NOW)
    expect(out).toEqual({ kind: 'wrong_code' })

    const rows = await ctx.db.execute(
      sql`select attempts from otp_challenges where id = ${c.challengeId}`,
    )
    const row = firstRow<{ attempts: number }>(rows)
    expect(Number(row?.attempts)).toBe(1)
  })

  // Important 2 from the Task 7 review: BookingInput's name has no bound of
  // its own, and contacts.name is varchar(120) — an over-length name must
  // come back as a normal refusal, not escape as a thrown RepoError from
  // upsertContact's 22001. Checked before any DB work, so the challenge is
  // never touched and the same code can still be used with a shorter name.
  it('refuses a name over 120 characters as a return value, not a throw', async () => {
    const f = await clinic()
    const tooLong = 'ا'.repeat(121)
    const c = await code()
    const out = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(c, f, { name: tooLong }), NOW)
    expect(out.kind).toBe('refused')
    expect(await findContactByPhone(ctx.db, '09121234567')).toBeNull()
    const retry = await confirmBooking(ctx.db, { notifier: new RecordingNotifier() }, input(c, f, { name: 'مریم' }), NOW)
    expect(retry.kind).toBe('booked')
  })
})
