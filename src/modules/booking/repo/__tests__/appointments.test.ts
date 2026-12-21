import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { upsertContact } from '@/modules/booking/repo/contacts'
import { createService } from '@/modules/booking/repo/services'
import { createStaff } from '@/modules/booking/repo/staff'
import {
  createAppointment, listBlocking, countBookedSince, countActiveFuture, SlotTakenError,
} from '@/modules/booking/repo/appointments'
import { RepoError } from '@/modules/booking/repo/pg-error'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const T = (iso: string) => new Date(iso)

async function fixtures() {
  const contact = await upsertContact(ctx.db, { phone: '09121234567' })
  const service = await createService(ctx.db, {
    name: 'مشاوره', slug: 'moshavere', durationMinutes: 30, priceToman: 500_000,
  })
  const doctor = await createStaff(ctx.db, { name: 'دکتر الف' })
  return { contact, service, doctor }
}

function slot(f: Awaited<ReturnType<typeof fixtures>>, from: string, to: string, extra: Partial<Parameters<typeof createAppointment>[1]> = {}) {
  return {
    contactId: f.contact.id, serviceId: f.service.id, staffId: f.doctor.id,
    startsAt: T(from), endsAt: T(to), blocksFrom: T(from), blocksUntil: T(to),
    status: 'confirmed' as const, priceToman: 500_000, createdAt: T(from),
    ...extra,
  }
}

describe('createAppointment', () => {
  it('stores the row and the price it was booked at', async () => {
    const f = await fixtures()
    const row = await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z'))
    expect(row.status).toBe('confirmed')
    expect(row.priceToman).toBe(500_000)
    expect(row.source).toBe('site')
  })

  it('refuses a second active booking that overlaps the same doctor, with SlotTakenError', async () => {
    const f = await fixtures()
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z'))
    const err = await createAppointment(ctx.db, slot(f, '2026-09-20T05:45:00Z', '2026-09-20T06:15:00Z')).catch((e) => e)
    expect(err).toBeInstanceOf(SlotTakenError)
    expect(err).toBeInstanceOf(RepoError)
    // The driver's .detail quotes both ranges; none of it may survive.
    expect(err.message).not.toMatch(/2026|staff_id|tstzrange/)
  })

  it('lets an appointment start exactly when the previous one ends (half-open)', async () => {
    const f = await fixtures()
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z'))
    await expect(createAppointment(ctx.db, slot(f, '2026-09-20T06:00:00Z', '2026-09-20T06:30:00Z'))).resolves.toBeTruthy()
  })

  it('lets two doctors hold the same time', async () => {
    const f = await fixtures()
    const other = await createStaff(ctx.db, { name: 'دکتر ب' })
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z'))
    await expect(createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z', { staffId: other.id }))).resolves.toBeTruthy()
  })

  it('ignores a cancelled row when checking overlap', async () => {
    const f = await fixtures()
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z', { status: 'cancelled' }))
    await expect(createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z'))).resolves.toBeTruthy()
  })

  it('excludes on the blocking range, not the visible one', async () => {
    const f = await fixtures()
    // 30-minute appointment with a 15-minute buffer after: blocks until 06:15.
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z', { blocksUntil: T('2026-09-20T06:15:00Z') }))
    await expect(createAppointment(ctx.db, slot(f, '2026-09-20T06:00:00Z', '2026-09-20T06:30:00Z'))).rejects.toBeInstanceOf(SlotTakenError)
  })

  it('refuses a blocking range that does not cover the appointment', async () => {
    const f = await fixtures()
    await expect(createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z', { blocksFrom: T('2026-09-20T05:45:00Z') })))
      .rejects.toBeInstanceOf(RepoError)
  })
})

describe('listBlocking', () => {
  it('returns active rows overlapping the range, half-open, for one doctor only', async () => {
    const f = await fixtures()
    const other = await createStaff(ctx.db, { name: 'دکتر ب' })
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z'))
    await createAppointment(ctx.db, slot(f, '2026-09-20T09:00:00Z', '2026-09-20T09:30:00Z', { status: 'no_show' }))
    await createAppointment(ctx.db, slot(f, '2026-09-20T07:00:00Z', '2026-09-20T07:30:00Z', { staffId: other.id }))
    await createAppointment(ctx.db, slot(f, '2026-09-21T05:30:00Z', '2026-09-21T06:00:00Z'))

    const rows = await listBlocking(ctx.db, f.doctor.id, T('2026-09-20T00:00:00Z'), T('2026-09-21T00:00:00Z'))
    expect(rows.map((r) => r.blocksFrom.toISOString())).toEqual(['2026-09-20T05:30:00.000Z'])
  })

  it('does not return a row that ends exactly at the range start', async () => {
    const f = await fixtures()
    await createAppointment(ctx.db, slot(f, '2026-09-19T23:30:00Z', '2026-09-20T00:00:00Z'))
    expect(await listBlocking(ctx.db, f.doctor.id, T('2026-09-20T00:00:00Z'), T('2026-09-21T00:00:00Z'))).toEqual([])
  })
})

describe('the two per-contact counts', () => {
  it('countBookedSince counts rows created at or after `since`, any status', async () => {
    const f = await fixtures()
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z', { createdAt: T('2026-09-10T10:00:00Z') }))
    await createAppointment(ctx.db, slot(f, '2026-09-21T05:30:00Z', '2026-09-21T06:00:00Z', { createdAt: T('2026-09-10T10:20:00Z'), status: 'cancelled' }))
    expect(await countBookedSince(ctx.db, f.contact.id, T('2026-09-10T10:10:00Z'))).toBe(1)
    expect(await countBookedSince(ctx.db, f.contact.id, T('2026-09-10T09:00:00Z'))).toBe(2)
  })

  it('countActiveFuture counts active rows starting after `from`, optionally per service', async () => {
    const f = await fixtures()
    const laser = await createService(ctx.db, { name: 'لیزر', slug: 'laser', durationMinutes: 30, priceToman: 900_000 })
    await createAppointment(ctx.db, slot(f, '2026-09-20T05:30:00Z', '2026-09-20T06:00:00Z'))
    await createAppointment(ctx.db, slot(f, '2026-09-21T05:30:00Z', '2026-09-21T06:00:00Z', { serviceId: laser.id }))
    await createAppointment(ctx.db, slot(f, '2026-09-22T05:30:00Z', '2026-09-22T06:00:00Z', { status: 'cancelled' }))
    await createAppointment(ctx.db, slot(f, '2026-09-01T05:30:00Z', '2026-09-01T06:00:00Z'))   // past

    const now = T('2026-09-10T00:00:00Z')
    expect(await countActiveFuture(ctx.db, f.contact.id, now)).toBe(2)
    expect(await countActiveFuture(ctx.db, f.contact.id, now, f.service.id)).toBe(1)
  })
})
