import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import {
  createService, listServices, updateService, archiveService, unarchiveService, serviceBySlug, serviceById,
} from '../services'

let ctx: Awaited<ReturnType<typeof createTestDb>>

beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

describe('services', () => {
  it('creates a service with duration and price', async () => {
    const s = await createService(ctx.db, {
      name: 'ویزیت عمومی',
      slug: 'vizit-omumi',
      durationMinutes: 20,
      priceToman: 300_000,
    })
    expect(s.durationMinutes).toBe(20)
    expect(s.priceToman).toBe(300_000)
    expect(s.bufferBeforeMinutes).toBe(0)
    expect(s.bufferAfterMinutes).toBe(0)
    expect(s.archivedAt).toBeNull()
  })

  it('rejects a non-positive duration', async () => {
    await expect(
      createService(ctx.db, { name: 'بد', slug: 'bad-1', durationMinutes: 0, priceToman: 1000 }),
    ).rejects.toThrow()
  })

  it('rejects a negative price', async () => {
    await expect(
      createService(ctx.db, { name: 'بد', slug: 'bad-2', durationMinutes: 20, priceToman: -1 }),
    ).rejects.toThrow()
  })

  it('hides archived services from the default listing but keeps the row', async () => {
    const s = await createService(ctx.db, {
      name: 'ویزیت عمومی', slug: 'vizit-omumi', durationMinutes: 20, priceToman: 300_000,
    })
    await archiveService(ctx.db, s.id)
    expect(await listServices(ctx.db)).toHaveLength(0)
    expect(await listServices(ctx.db, { includeArchived: true })).toHaveLength(1)
  })

  it('patches one field and leaves the rest', async () => {
    const s = await createService(ctx.db, {
      name: 'ویزیت عمومی', slug: 'vizit-omumi', durationMinutes: 20, priceToman: 300_000,
    })
    const u = await updateService(ctx.db, s.id, { priceToman: 350_000 })
    expect(u.priceToman).toBe(350_000)
    expect(u.durationMinutes).toBe(20)
  })

  it('rejects updating a service that does not exist', async () => {
    await expect(
      updateService(ctx.db, '00000000-0000-0000-0000-000000000000', { priceToman: 1 }),
    ).rejects.toThrow('خدمت پیدا نشد')
  })

  it('rejects archiving a service that does not exist', async () => {
    await expect(
      archiveService(ctx.db, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow('خدمت پیدا نشد')
  })
})

describe('unarchiveService', () => {
  it('restores an archived service so it reappears in the default listing', async () => {
    const s = await createService(ctx.db, {
      name: 'ویزیت عمومی', slug: 'vizit-omumi', durationMinutes: 20, priceToman: 300_000,
    })
    await archiveService(ctx.db, s.id)
    expect(await listServices(ctx.db)).toHaveLength(0)
    const restored = await unarchiveService(ctx.db, s.id)
    expect(restored.archivedAt).toBeNull()
    const active = await listServices(ctx.db)
    expect(active.map((r) => r.id)).toEqual([s.id])
  })

  it('rejects an unknown id', async () => {
    await expect(
      unarchiveService(ctx.db, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow('خدمت پیدا نشد')
  })

  it('rejects a service that is already active', async () => {
    const s = await createService(ctx.db, {
      name: 'ویزیت عمومی', slug: 'vizit-omumi', durationMinutes: 20, priceToman: 300_000,
    })
    await expect(unarchiveService(ctx.db, s.id)).rejects.toThrow('خدمت پیدا نشد')
  })
})

describe('service slug and price basis', () => {
  it('defaults priceBasis to fixed', async () => {
    const s = await createService(ctx.db, {
      name: 'مشاوره', slug: 'moshavere', durationMinutes: 20, priceToman: 300_000,
    })
    expect(s.priceBasis).toBe('fixed')
    expect(s.notFor).toBeNull()
  })

  it('stores per_session for a service sold as a course', async () => {
    const s = await createService(ctx.db, {
      name: 'اندولیفت', slug: 'endolift', durationMinutes: 90,
      priceToman: 12_000_000, priceBasis: 'per_session',
      notFor: 'بارداری و شیردهی',
    })
    expect(s.priceBasis).toBe('per_session')
    expect(s.notFor).toBe('بارداری و شیردهی')
  })

  it('clears notFor on update by passing null', async () => {
    const s = await createService(ctx.db, {
      name: 'اندولیفت', slug: 'endolift', durationMinutes: 90,
      priceToman: 12_000_000,
      notFor: 'بارداری و شیردهی',
    })
    expect(s.notFor).toBe('بارداری و شیردهی')
    const u = await updateService(ctx.db, s.id, { notFor: null })
    expect(u.notFor).toBeNull()
  })

  it('finds an active service by slug', async () => {
    await createService(ctx.db, {
      name: 'اندولیفت', slug: 'endolift', durationMinutes: 90, priceToman: 12_000_000,
    })
    expect((await serviceBySlug(ctx.db, 'endolift'))?.name).toBe('اندولیفت')
  })

  // These two must be indistinguishable to a visitor. An archived service that
  // 404s differently from an unknown one tells a stranger what the clinic used
  // to offer, and it is a different code path waiting to leak a 500.
  it('returns null for an unknown slug', async () => {
    expect(await serviceBySlug(ctx.db, 'does-not-exist')).toBeNull()
  })

  it('returns null for an archived slug, exactly like an unknown one', async () => {
    const s = await createService(ctx.db, {
      name: 'قدیمی', slug: 'ghadimi', durationMinutes: 30, priceToman: 500_000,
    })
    await archiveService(ctx.db, s.id)
    expect(await serviceBySlug(ctx.db, 'ghadimi')).toBeNull()
  })

  it('refuses a second service with the same slug', async () => {
    await createService(ctx.db, {
      name: 'یک', slug: 'takrari', durationMinutes: 30, priceToman: 100_000,
    })
    await expect(createService(ctx.db, {
      name: 'دو', slug: 'takrari', durationMinutes: 30, priceToman: 100_000,
    })).rejects.toThrow('این نشانی صفحه قبلاً استفاده شده')
  })

  it.each(['Endolift', 'endo lift', 'endo_lift', 'اندولیفت', '-endolift', 'endolift-'])(
    'refuses the malformed slug %s',
    async (slug) => {
      await expect(createService(ctx.db, {
        name: 'بد', slug, durationMinutes: 30, priceToman: 100_000,
      })).rejects.toThrow('نشانی صفحه فقط می‌تواند حروف انگلیسی کوچک، عدد و خط تیره باشد')
    },
  )

  it('serviceById answers null for an archived service exactly like an unknown one', async () => {
    const s = await createService(ctx.db, { name: 'لیزر', slug: 'laser', durationMinutes: 30, priceToman: 900_000 })
    expect(await serviceById(ctx.db, s.id)).toMatchObject({ id: s.id })
    await archiveService(ctx.db, s.id)
    expect(await serviceById(ctx.db, s.id)).toBeNull()
    expect(await serviceById(ctx.db, '00000000-0000-0000-0000-000000000000')).toBeNull()
  })
})
