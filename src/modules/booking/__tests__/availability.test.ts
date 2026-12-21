import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createService } from '@/modules/booking/repo/services'
import { createStaff, setStaffServices } from '@/modules/booking/repo/staff'
import { setWeeklyHours, setBreaks, addTimeOff } from '@/modules/booking/repo/hours'
import { upsertContact } from '@/modules/booking/repo/contacts'
import { createAppointment } from '@/modules/booking/repo/appointments'
import { updateSettings } from '@/modules/booking/repo/business'
import { availableSlots, availableDays } from '@/modules/booking/availability'
import { zonedTimeToUtc } from '@/modules/booking/time/clock'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const TZ = 'Asia/Tehran'
const H = (h: number, m = 0) => h * 60 + m
/** 1405/06/21 is Saturday 2026-09-12. The clinic works Saturday to Thursday. */
const SAT = { jy: 1405, jm: 6, jd: 21 }
const SUN = { jy: 1405, jm: 6, jd: 22 }
const FRI = { jy: 1405, jm: 6, jd: 27 }
/** A frozen "now": Saturday 08:00 Tehran. */
const NOW = zonedTimeToUtc('2026-09-12', H(8), TZ)

async function clinic() {
  const service = await createService(ctx.db, { name: 'مشاوره', slug: 'moshavere', durationMinutes: 30, priceToman: 500_000 })
  const doctor = await createStaff(ctx.db, { name: 'دکتر الف' })
  await setStaffServices(ctx.db, doctor.id, [service.id])
  // Saturday (6) through Thursday (4): 09:00–12:00.
  await setWeeklyHours(ctx.db, doctor.id, [6, 0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '12:00' })))
  return { service, doctor }
}

describe('availableSlots', () => {
  it('offers the shift on a working day, in minutes since local midnight', async () => {
    const { service, doctor } = await clinic()
    const slots = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: SUN }, NOW)
    expect(slots).toEqual([540, 555, 570, 585, 600, 615, 630, 645, 660, 675, 690])
  })

  it('offers nothing on a day with no shift', async () => {
    const { service, doctor } = await clinic()
    expect(await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: FRI }, NOW)).toEqual([])
  })

  it('applies the minimum notice to today only', async () => {
    const { service, doctor } = await clinic()
    // now 08:00 + 120 minutes notice = 10:00.
    const today = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: SAT }, NOW)
    expect(today[0]).toBe(H(10))
    const tomorrow = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: SUN }, NOW)
    expect(tomorrow[0]).toBe(H(9))
  })

  it('offers nothing for a day in the past', async () => {
    const { service, doctor } = await clinic()
    // Thursday the 19th — a day the clinic works, so this fails if the past
    // check is broken, unlike Friday the 20th which is empty anyway.
    const thursday = { jy: 1405, jm: 6, jd: 19 }
    expect(await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: thursday }, NOW)).toEqual([])
  })

  it('offers nothing past the horizon', async () => {
    const { service, doctor } = await clinic()
    await updateSettings(ctx.db, { maxHorizonDays: 3 })
    const inside = { jy: 1405, jm: 6, jd: 24 }   // Tuesday, +3
    const outside = { jy: 1405, jm: 6, jd: 25 }  // Wednesday, +4
    expect((await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: inside }, NOW)).length).toBeGreaterThan(0)
    expect(await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: outside }, NOW)).toEqual([])
  })

  it('subtracts breaks', async () => {
    const { service, doctor } = await clinic()
    await setBreaks(ctx.db, doctor.id, [{ weekday: 0, start: '10:00', end: '10:30' }])
    const slots = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: SUN }, NOW)
    expect(slots).not.toContain(H(9, 45))
    expect(slots).not.toContain(H(10, 15))
    expect(slots).toContain(H(10, 30))
  })

  it('subtracts time off, clamped to the day', async () => {
    const { service, doctor } = await clinic()
    // Off from Sunday 10:00 until Tuesday.
    await addTimeOff(ctx.db, {
      staffId: doctor.id,
      startsAt: zonedTimeToUtc('2026-09-13', H(10), TZ),
      endsAt: zonedTimeToUtc('2026-09-15', 0, TZ),
      reason: 'مرخصی',
    })
    const sun = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: SUN }, NOW)
    expect(sun).toEqual([540, 555, 570])   // 09:00, 09:15, 09:30 — 09:45 would end 10:15
    const mon = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: { jy: 1405, jm: 6, jd: 23 } }, NOW)
    expect(mon).toEqual([])
    const tue = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: { jy: 1405, jm: 6, jd: 24 } }, NOW)
    expect(tue[0]).toBe(H(9))
  })

  it('subtracts existing appointments by their blocking range', async () => {
    const { service, doctor } = await clinic()
    const contact = await upsertContact(ctx.db, { phone: '09121234567' })
    const startsAt = zonedTimeToUtc('2026-09-13', H(10), TZ)
    await createAppointment(ctx.db, {
      contactId: contact.id, serviceId: service.id, staffId: doctor.id,
      startsAt, endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      blocksFrom: startsAt, blocksUntil: new Date(startsAt.getTime() + 45 * 60_000),   // 15 min buffer after
      status: 'confirmed', priceToman: 500_000,
    })
    const slots = await availableSlots(ctx.db, { serviceId: service.id, staffId: doctor.id, day: SUN }, NOW)
    expect(slots).not.toContain(H(10))
    expect(slots).not.toContain(H(10, 30))   // would overlap the buffer
    expect(slots).toContain(H(10, 45))
  })

  it('uses the service buffers and the business slot step', async () => {
    const { doctor } = await clinic()
    await updateSettings(ctx.db, { slotStepMinutes: 20 })
    const laser = await createService(ctx.db, {
      name: 'لیزر', slug: 'laser', durationMinutes: 40, priceToman: 900_000, bufferAfterMinutes: 20,
    })
    await setStaffServices(ctx.db, doctor.id, [laser.id])
    const slots = await availableSlots(ctx.db, { serviceId: laser.id, staffId: doctor.id, day: SUN }, NOW)
    // 09:00–12:00 on a 20-minute grid, 60 minutes needed per slot: 09:00, 09:20 … 11:00.
    expect(slots).toEqual([540, 560, 580, 600, 620, 640, 660])
  })

  it('offers nothing when the doctor does not perform the service', async () => {
    const { service } = await clinic()
    const other = await createStaff(ctx.db, { name: 'دکتر ب' })
    await setWeeklyHours(ctx.db, other.id, [{ weekday: 0, start: '09:00', end: '12:00' }])
    expect(await availableSlots(ctx.db, { serviceId: service.id, staffId: other.id, day: SUN }, NOW)).toEqual([])
  })

  it('offers nothing for an archived or unknown service', async () => {
    const { doctor } = await clinic()
    expect(await availableSlots(ctx.db, { serviceId: '00000000-0000-0000-0000-000000000000', staffId: doctor.id, day: SUN }, NOW)).toEqual([])
  })
})

describe('availableDays', () => {
  it('counts free slots per day over the range, zero on closed and past days', async () => {
    const { service, doctor } = await clinic()
    const days = await availableDays(ctx.db, { serviceId: service.id, staffId: doctor.id, from: { jy: 1405, jm: 6, jd: 20 }, days: 8 }, NOW)
    expect(days.map((d) => d.free)).toEqual([
      0,   // Fri 20 — yesterday, and a Friday
      7,   // Sat 21 — today, from 10:00: 10:00, 10:15 … 11:30
      11,  // Sun 22
      11,  // Mon 23
      11,  // Tue 24
      11,  // Wed 25
      11,  // Thu 26
      0,   // Fri 27
    ])
    expect(days[1].day).toEqual(SAT)
  })

  it('returns one entry per day of the requested range for a 60-day window', async () => {
    // Asserts shape only — the length of the reply. Nothing here counts queries;
    // the "one read per table" design is in loadContext's comment, not pinned by a test.
    const { service, doctor } = await clinic()
    const days = await availableDays(ctx.db, { serviceId: service.id, staffId: doctor.id, from: SAT, days: 60 }, NOW)
    expect(days).toHaveLength(60)
  })
})
