import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { RecordingNotifier } from '@/modules/booking/notify'
import { createService, archiveService } from '@/modules/booking/repo/services'
import { createStaff, setStaffServices } from '@/modules/booking/repo/staff'
import { setWeeklyHours } from '@/modules/booking/repo/hours'
import { zonedTimeToUtc } from '@/modules/booking/time/clock'
import { loadDaysWith, loadSlotsWith, sendCodeWith, bookWith, serviceExistsWith } from '../handlers'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const NOW = zonedTimeToUtc('2026-09-12', 8 * 60, 'Asia/Tehran')

async function clinic() {
  const service = await createService(ctx.db, { name: 'مشاوره', slug: 'moshavere', durationMinutes: 30, priceToman: 500_000 })
  const doctor = await createStaff(ctx.db, { name: 'دکتر الف' })
  await setStaffServices(ctx.db, doctor.id, [service.id])
  await setWeeklyHours(ctx.db, doctor.id, [{ weekday: 0, start: '09:00', end: '12:00' }])
  return { service, doctor }
}

describe('handlers', () => {
  it('resolve the slug, never an id, and refuse an unknown or archived one the same way', async () => {
    const { service, doctor } = await clinic()
    expect(await serviceExistsWith(ctx.db, 'moshavere')).toBe(true)
    expect(await serviceExistsWith(ctx.db, 'nope')).toBe(false)
    await expect(loadSlotsWith(ctx.db, { slug: 'nope', staffId: doctor.id, day: '1405/06/22' }, NOW)).rejects.toThrow('این خدمت')
    await archiveService(ctx.db, service.id)
    expect(await serviceExistsWith(ctx.db, 'moshavere')).toBe(false)
    await expect(loadSlotsWith(ctx.db, { slug: 'moshavere', staffId: doctor.id, day: '1405/06/22' }, NOW)).rejects.toThrow('این خدمت')
  })

  it('load a day and a range', async () => {
    const { doctor } = await clinic()
    const slots = await loadSlotsWith(ctx.db, { slug: 'moshavere', staffId: doctor.id, day: '۱۴۰۵/۰۶/۲۲' }, NOW)
    expect(slots[0]).toBe(540)
    const days = await loadDaysWith(ctx.db, { slug: 'moshavere', staffId: doctor.id, from: '1405/06/21', days: 3 }, NOW)
    expect(days.map((d) => d.free)).toEqual([0, 11, 0])
  })

  it('refuse a malformed staff id like a missing one, not as a 500', async () => {
    await clinic()
    await expect(loadSlotsWith(ctx.db, { slug: 'moshavere', staffId: 'nope', day: '1405/06/22' }, NOW)).rejects.toThrow('پزشک')
  })

  it('hand a failed SMS to the reporter, so «خطاها» shows it', async () => {
    await clinic()
    const reported: [string, string][] = []
    const down = { send: async () => { throw new Error('provider down') } }
    await expect(sendCodeWith(ctx.db, down, { phone: '0912 123 4567' }, NOW, (failure, source) => { reported.push([failure, source]) }))
      .rejects.toThrow('ارسال پیامک')
    expect(reported).toEqual([['sms_failed', 'otp:booking']])
  })

  it('send a code and book with it, end to end through the boundary', async () => {
    const { doctor } = await clinic()
    const notifier = new RecordingNotifier()
    const sent = await sendCodeWith(ctx.db, notifier, { phone: '0912 123 4567' }, NOW)
    expect(sent.expiresInSeconds).toBe(300)
    const out = await bookWith(ctx.db, notifier, {
      slug: 'moshavere', staffId: doctor.id, day: '1405/06/22', startMinutes: 600,
      challengeId: sent.challengeId, code: notifier.sent[0].params.code, name: 'مریم',
    }, NOW)
    // The client needs neither the appointment id nor the phone; the
    // boundary strips them so they never travel over the wire.
    expect(out).toEqual({ kind: 'booked' })
  })
})
