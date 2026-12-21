import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createService } from '@/modules/booking/repo/services'
import { listAdvisories } from '@/modules/booking/repo/advisories'
import { addAdvisoryAction } from '../services/create-advisory'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

async function aService() {
  return createService(ctx.db, {
    name: 'اندولیفت', slug: 'endolift', durationMinutes: 90, priceToman: 12_000_000,
  })
}

function form(serviceId: string, text: string) {
  const fd = new FormData()
  fd.set('serviceId', serviceId)
  fd.set('text', text)
  return fd
}

describe('addAdvisoryAction', () => {
  it('creates an advisory from form data and says so', async () => {
    const s = await aService()
    await expect(addAdvisoryAction(ctx.db, form(s.id, 'بارداری'))).resolves.toEqual({ ok: true })
    expect(await listAdvisories(ctx.db, s.id)).toHaveLength(1)
  })

  // The action RETURNS its refusal — a thrown message is redacted to a digest
  // in a production build, so every case below asserts on the resolved value.
  it('rejects empty text instead of creating a blank line', async () => {
    const s = await aService()
    await expect(addAdvisoryAction(ctx.db, form(s.id, '   ')))
      .resolves.toEqual({ error: 'این فیلد نمی‌تواند خالی باشد' })
    expect(await listAdvisories(ctx.db, s.id)).toHaveLength(0)
  })

  it('rejects text past the 200-character bound rather than letting Postgres do it', async () => {
    const s = await aService()
    await expect(addAdvisoryAction(ctx.db, form(s.id, 'ا'.repeat(201))))
      .resolves.toEqual({ error: 'متن طولانی‌تر از حد مجاز است' })
  })

  it('treats a malformed service id exactly like a missing one', async () => {
    await expect(addAdvisoryAction(ctx.db, form('not-a-uuid', 'بارداری')))
      .resolves.toEqual({ error: 'خدمت پیدا نشد' })
  })

  it('gives the same message for a well-formed id that does not exist', async () => {
    await expect(
      addAdvisoryAction(ctx.db, form('00000000-0000-0000-0000-000000000000', 'بارداری')),
    ).resolves.toEqual({ error: 'خدمت پیدا نشد' })
  })
})
