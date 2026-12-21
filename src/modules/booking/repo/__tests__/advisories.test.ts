import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createService } from '../services'
import { createAdvisory, listAdvisories, deactivateAdvisory } from '../advisories'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

async function aService() {
  return createService(ctx.db, {
    name: 'اندولیفت', slug: 'endolift', durationMinutes: 90, priceToman: 12_000_000,
  })
}

describe('service advisories', () => {
  it('returns an empty list for a service with none, not a placeholder row', async () => {
    const s = await aService()
    expect(await listAdvisories(ctx.db, s.id)).toEqual([])
  })

  it('lists active advisories in sort order', async () => {
    const s = await aService()
    await createAdvisory(ctx.db, { serviceId: s.id, text: 'داروی خاص', sortOrder: 2 })
    await createAdvisory(ctx.db, { serviceId: s.id, text: 'بارداری', sortOrder: 1 })
    expect((await listAdvisories(ctx.db, s.id)).map((a) => a.text))
      .toEqual(['بارداری', 'داروی خاص'])
  })

  it('hides a deactivated advisory but keeps the row', async () => {
    const s = await aService()
    const a = await createAdvisory(ctx.db, { serviceId: s.id, text: 'بارداری', sortOrder: 1 })
    await deactivateAdvisory(ctx.db, a.id)
    expect(await listAdvisories(ctx.db, s.id)).toEqual([])
  })

  it('keeps one service advisories out of another service', async () => {
    const a = await aService()
    const b = await createService(ctx.db, {
      name: 'لیزر', slug: 'laser', durationMinutes: 30, priceToman: 900_000,
    })
    await createAdvisory(ctx.db, { serviceId: a.id, text: 'بارداری', sortOrder: 1 })
    expect(await listAdvisories(ctx.db, b.id)).toEqual([])
  })

  it('refuses text longer than the column bound', async () => {
    const s = await aService()
    await expect(createAdvisory(ctx.db, {
      serviceId: s.id, text: 'ا'.repeat(201), sortOrder: 1,
    })).rejects.toThrow()
  })

  it('refuses text longer than the column bound with a Persian message', async () => {
    const s = await aService()
    await expect(createAdvisory(ctx.db, {
      serviceId: s.id, text: 'ا'.repeat(201), sortOrder: 1,
    })).rejects.toThrow('متن طولانی‌تر از حد مجاز است')
  })

  it('refuses an advisory for a service that does not exist', async () => {
    await expect(createAdvisory(ctx.db, {
      serviceId: '00000000-0000-0000-0000-000000000000', text: 'بارداری', sortOrder: 1,
    })).rejects.toThrow('خدمت پیدا نشد')
  })

  it('rejects deactivating an advisory that does not exist', async () => {
    await expect(
      deactivateAdvisory(ctx.db, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow('یادآوری پیدا نشد')
  })
})
