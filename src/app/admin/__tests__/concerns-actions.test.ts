import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createService } from '@/modules/booking/repo/services'
import { listConcerns } from '@/modules/booking/repo/concerns'
import { addConcernAction } from '../concerns/create-concern'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

async function aService() {
  return createService(ctx.db, {
    name: 'اندولیفت', slug: 'endolift', durationMinutes: 90, priceToman: 12_000_000,
  })
}

function form(entries: { title: string; ctaText: string; serviceId: string }) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(entries)) fd.set(k, v)
  return fd
}

describe('addConcernAction', () => {
  it('creates a concern from form data and says so', async () => {
    const s = await aService()
    await expect(addConcernAction(ctx.db, form({
      title: 'چروک', ctaText: 'برای از بین بردن چروک، نوبت بگیر', serviceId: s.id,
    }))).resolves.toEqual({ ok: true })
    expect(await listConcerns(ctx.db)).toHaveLength(1)
  })

  // The action RETURNS its refusal — a thrown message is redacted to a digest
  // in a production build, so every case below asserts on the resolved value.
  it('rejects an empty title instead of creating a blank link', async () => {
    const s = await aService()
    await expect(addConcernAction(ctx.db, form({ title: '   ', ctaText: 'نوبت بگیر', serviceId: s.id })))
      .resolves.toEqual({ error: 'این فیلد نمی‌تواند خالی باشد' })
    expect(await listConcerns(ctx.db)).toHaveLength(0)
  })

  it('rejects a title past the column bound rather than letting Postgres do it', async () => {
    const s = await aService()
    await expect(addConcernAction(ctx.db, form({
      title: 'ا'.repeat(101), ctaText: 'نوبت بگیر', serviceId: s.id,
    }))).resolves.toEqual({ error: 'متن طولانی‌تر از حد مجاز است' })
  })

  it('rejects a CTA past the column bound', async () => {
    const s = await aService()
    await expect(addConcernAction(ctx.db, form({
      title: 'چروک', ctaText: 'ا'.repeat(101), serviceId: s.id,
    }))).resolves.toEqual({ error: 'متن طولانی‌تر از حد مجاز است' })
  })

  // A malformed id must answer exactly like a missing one. Postgres raises
  // 22P02 on a bad uuid, which becomes a 500 unless something refuses it first.
  it('treats a malformed service id exactly like a missing one', async () => {
    await expect(addConcernAction(ctx.db, form({ title: 'چروک', ctaText: 'نوبت بگیر', serviceId: 'not-a-uuid' })))
      .resolves.toEqual({ error: 'خدمت پیدا نشد' })
  })

  it('gives the same message for a well-formed id that does not exist', async () => {
    await expect(addConcernAction(ctx.db, form({
      title: 'چروک', ctaText: 'نوبت بگیر', serviceId: '00000000-0000-0000-0000-000000000000',
    }))).resolves.toEqual({ error: 'خدمت پیدا نشد' })
  })
})
