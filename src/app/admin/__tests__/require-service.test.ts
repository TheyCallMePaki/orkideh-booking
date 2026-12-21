import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { createService, archiveService } from '@/modules/booking/repo/services'
import { requireServiceId } from '../services/require-service'
import { FormError } from '@/lib/admin-forms'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

describe('requireServiceId', () => {
  // Both refusals are a FormError — the class `asActionState` lets through to
  // the screen — and carry the same message, so the caller cannot tell them apart.
  it('rejects a malformed id with the not-found message', async () => {
    await expect(requireServiceId(ctx.db, 'not-a-uuid')).rejects.toThrow(FormError)
    await expect(requireServiceId(ctx.db, 'not-a-uuid')).rejects.toThrow('خدمت پیدا نشد')
  })

  it('gives the same message for a well-formed id that does not exist', async () => {
    const missing = '00000000-0000-0000-0000-000000000000'
    await expect(requireServiceId(ctx.db, missing)).rejects.toThrow(FormError)
    await expect(requireServiceId(ctx.db, missing)).rejects.toThrow('خدمت پیدا نشد')
  })

  it('returns the id for an existing, active service', async () => {
    const s = await createService(ctx.db, {
      name: 'اندولیفت', slug: 'endolift', durationMinutes: 90, priceToman: 12_000_000,
    })
    expect(await requireServiceId(ctx.db, s.id)).toBe(s.id)
  })

  // listServices() hides archived services by default (services.ts), so an
  // archived service's own id is indistinguishable here from one that never
  // existed at all — same message, same code path.
  it('rejects an archived service, since listServices hides archived ones', async () => {
    const s = await createService(ctx.db, {
      name: 'اندولیفت', slug: 'endolift', durationMinutes: 90, priceToman: 12_000_000,
    })
    await archiveService(ctx.db, s.id)
    await expect(requireServiceId(ctx.db, s.id)).rejects.toThrow('خدمت پیدا نشد')
  })
})
