import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createService, archiveService } from '../services'
import { createConcern, listConcerns, deactivateConcern } from '../concerns'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

async function endolift() {
  return createService(ctx.db, {
    name: 'اندولیفت', slug: 'endolift', durationMinutes: 90, priceToman: 12_000_000,
  })
}

describe('concerns', () => {
  it('returns the service slug, never its id — the id must not reach a URL', async () => {
    const s = await endolift()
    await createConcern(ctx.db, {
      title: 'چروک', ctaText: 'برای از بین بردن چروک، نوبت بگیر', serviceId: s.id,
    })
    const [c] = await listConcerns(ctx.db)
    expect(c.serviceSlug).toBe('endolift')
    expect(c).not.toHaveProperty('serviceId')
  })

  // The one that matters. Archiving a service must take its concern links down
  // with it, or the site keeps advertising a treatment straight into a 404.
  it('hides a concern whose service has been archived', async () => {
    const s = await endolift()
    await createConcern(ctx.db, { title: 'چروک', ctaText: 'نوبت بگیر', serviceId: s.id })
    await archiveService(ctx.db, s.id)
    expect(await listConcerns(ctx.db)).toEqual([])
  })

  it('hides a deactivated concern but keeps the row', async () => {
    const s = await endolift()
    await createConcern(ctx.db, {
      title: 'چروک', ctaText: 'نوبت بگیر', serviceId: s.id, active: false,
    })
    expect(await listConcerns(ctx.db)).toEqual([])
  })

  it('lists in sort order', async () => {
    const s = await endolift()
    await createConcern(ctx.db, { title: 'لک', ctaText: 'نوبت', serviceId: s.id, sortOrder: 2 })
    await createConcern(ctx.db, { title: 'چروک', ctaText: 'نوبت', serviceId: s.id, sortOrder: 1 })
    expect((await listConcerns(ctx.db)).map((c) => c.title)).toEqual(['چروک', 'لک'])
  })

  it('refuses a concern pointing at no service', async () => {
    await expect(createConcern(ctx.db, {
      title: 'چروک', ctaText: 'نوبت بگیر',
      serviceId: '00000000-0000-0000-0000-000000000000',
    })).rejects.toThrow('خدمت پیدا نشد')
  })

  it('hides a concern after it is deactivated', async () => {
    const s = await endolift()
    const c = await createConcern(ctx.db, { title: 'چروک', ctaText: 'نوبت بگیر', serviceId: s.id })
    await deactivateConcern(ctx.db, c.id)
    expect(await listConcerns(ctx.db)).toEqual([])
  })

  it('rejects deactivating a concern that does not exist', async () => {
    await expect(
      deactivateConcern(ctx.db, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow('لینک پیدا نشد')
  })
})
