import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDb } from '@/db/__tests__/testDb'
import { staff } from '@/modules/booking/schema'
import {
  createStaff, setStaffServices, staffForService, updateStaff, archiveStaff, listStaff,
} from '../staff'
import { createService } from '../services'
import { RepoError } from '../pg-error'

let ctx: Awaited<ReturnType<typeof createTestDb>>

beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

describe('staff', () => {
  it('creates a bookable person', async () => {
    const s = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    expect(s.name).toBe('دکتر رضایی')
    expect(s.archivedAt).toBeNull()
  })

  it('links a staff member to the services they perform', async () => {
    const doctor = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const visit = await createService(ctx.db, {
      name: 'ویزیت', slug: 'vizit-1', durationMinutes: 20, priceToman: 300_000,
    })
    await setStaffServices(ctx.db, doctor.id, [visit.id])
    const found = await staffForService(ctx.db, visit.id)
    expect(found.map((s) => s.id)).toEqual([doctor.id])
  })

  it('replaces the link set rather than appending to it', async () => {
    const doctor = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const a = await createService(ctx.db, { name: 'الف', slug: 'alef', durationMinutes: 20, priceToman: 1 })
    const b = await createService(ctx.db, { name: 'ب', slug: 'be', durationMinutes: 20, priceToman: 1 })
    await setStaffServices(ctx.db, doctor.id, [a.id])
    await setStaffServices(ctx.db, doctor.id, [b.id])
    expect(await staffForService(ctx.db, a.id)).toHaveLength(0)
    expect(await staffForService(ctx.db, b.id)).toHaveLength(1)
  })

  it('drops the links when a staff member is deleted', async () => {
    const doctor = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const visit = await createService(ctx.db, {
      name: 'ویزیت', slug: 'vizit', durationMinutes: 20, priceToman: 1,
    })
    await setStaffServices(ctx.db, doctor.id, [visit.id])
    await ctx.db.delete(staff).where(eq(staff.id, doctor.id))
    expect(await staffForService(ctx.db, visit.id)).toHaveLength(0)
  })

  it('leaves the existing set untouched when the replacement insert fails, sanitised', async () => {
    const doctor = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const visit = await createService(ctx.db, {
      name: 'ویزیت', slug: 'vizit', durationMinutes: 20, priceToman: 1,
    })
    await setStaffServices(ctx.db, doctor.id, [visit.id])
    let caught: unknown
    try {
      await setStaffServices(ctx.db, doctor.id, [
        visit.id,
        '00000000-0000-0000-0000-000000000000',
      ])
      throw new Error('expected setStaffServices to reject')
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(RepoError)
    expect((caught as Error).message).toBe('خدمت پیدا نشد')
    expect((caught as Error).message).not.toContain('Failed query')
    const found = await staffForService(ctx.db, visit.id)
    expect(found.map((s) => s.id)).toEqual([doctor.id])
  })

  it('excludes archived staff from staffForService', async () => {
    const doctor = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const visit = await createService(ctx.db, {
      name: 'ویزیت', slug: 'vizit', durationMinutes: 20, priceToman: 1,
    })
    await setStaffServices(ctx.db, doctor.id, [visit.id])
    await ctx.db.update(staff).set({ archivedAt: new Date() }).where(eq(staff.id, doctor.id))
    expect(await staffForService(ctx.db, visit.id)).toEqual([])
  })
})

describe('updateStaff', () => {
  it('patches one field and leaves the rest', async () => {
    const s = await createStaff(ctx.db, { name: 'دکتر رضایی', title: 'متخصص پوست' })
    const u = await updateStaff(ctx.db, s.id, { title: 'متخصص مو' })
    expect(u.title).toBe('متخصص مو')
    expect(u.name).toBe('دکتر رضایی')
  })

  it('rejects updating a staff member that does not exist', async () => {
    await expect(
      updateStaff(ctx.db, '00000000-0000-0000-0000-000000000000', { name: 'x' }),
    ).rejects.toThrow('پرسنل پیدا نشد')
  })
})

describe('archiveStaff', () => {
  it('hides the archived staff member from listStaff and staffForService', async () => {
    const doctor = await createStaff(ctx.db, { name: 'دکتر رضایی' })
    const visit = await createService(ctx.db, {
      name: 'ویزیت', slug: 'vizit-archive', durationMinutes: 20, priceToman: 1,
    })
    await setStaffServices(ctx.db, doctor.id, [visit.id])
    const archived = await archiveStaff(ctx.db, doctor.id)
    expect(archived.archivedAt).not.toBeNull()
    expect(await listStaff(ctx.db)).toHaveLength(0)
    expect(await staffForService(ctx.db, visit.id)).toHaveLength(0)
  })

  it('rejects archiving a staff member that does not exist', async () => {
    await expect(
      archiveStaff(ctx.db, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow('پرسنل پیدا نشد')
  })
})
