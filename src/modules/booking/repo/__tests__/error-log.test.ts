import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { errorLog } from '@/modules/booking/schema'
import { countErrorsSince, listErrors, recordError, reportSafely } from '@/modules/booking/repo/error-log'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const AT = new Date('2026-10-03T08:20:00Z')
const at = (minutes: number) => new Date(AT.getTime() + minutes * 60_000)
const HOUR = new Date('2026-10-03T08:00:00Z')
const ROUTE = '/app/nobat/[slug]/page'

describe('recordError', () => {
  it('counts repeats inside one hour on one row', async () => {
    await recordError(ctx.db, { source: ROUTE, kind: 'render:TypeError', digest: 'd1' }, at(0))
    await recordError(ctx.db, { source: ROUTE, kind: 'render:TypeError', digest: 'd2' }, at(30))
    const rows = await ctx.db.select().from(errorLog)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ hour: HOUR, count: 2, firstAt: at(0), lastAt: at(30), lastDigest: 'd2' })
  })

  it('starts a new row for a new hour, a new source or a new kind', async () => {
    await recordError(ctx.db, { source: ROUTE, kind: 'render:TypeError' }, at(0))
    await recordError(ctx.db, { source: ROUTE, kind: 'render:TypeError' }, at(45))
    await recordError(ctx.db, { source: ROUTE, kind: 'action:Error' }, at(1))
    await recordError(ctx.db, { source: 'otp:booking', kind: 'sms_failed' }, at(2))
    expect(await ctx.db.select().from(errorLog)).toHaveLength(4)
  })

  it('cuts long fields to their columns', async () => {
    await recordError(ctx.db, { source: 'x'.repeat(500), kind: 'y'.repeat(500), digest: 'z'.repeat(500) }, AT)
    const [row] = await ctx.db.select().from(errorLog)
    expect([row.source.length, row.kind.length, row.lastDigest?.length]).toEqual([120, 60, 64])
  })

  it('prunes rows older than 90 days when it starts a new hour-row', async () => {
    await recordError(ctx.db, { source: 's', kind: 'k' }, new Date(AT.getTime() - 91 * 86_400_000))
    await recordError(ctx.db, { source: 's', kind: 'k' }, AT)
    const rows = await ctx.db.select().from(errorLog)
    expect(rows.map((r) => r.hour)).toEqual([HOUR])
  })
})

describe('reading it back', () => {
  it('lists newest first and counts the last 24 hours', async () => {
    await recordError(ctx.db, { source: 's', kind: 'old' }, new Date(AT.getTime() - 2 * 86_400_000))
    await recordError(ctx.db, { source: 's', kind: 'recent' }, at(-180))
    await recordError(ctx.db, { source: 's', kind: 'now' }, AT)
    await recordError(ctx.db, { source: 's', kind: 'now' }, at(1))
    const rows = await listErrors(ctx.db, new Date(AT.getTime() - 7 * 86_400_000))
    expect(rows.map((r) => [r.kind, r.count])).toEqual([['now', 2], ['recent', 1], ['old', 1]])
    expect(await countErrorsSince(ctx.db, new Date(AT.getTime() - 86_400_000))).toBe(3)
  })
})

describe('reportSafely', () => {
  it('never throws, and does nothing without a reporter', async () => {
    await expect(reportSafely(() => { throw new Error('logger down') }, 'sms_failed', 'otp:booking')).resolves.toBeUndefined()
    await expect(reportSafely(undefined, 'sms_failed', 'otp:booking')).resolves.toBeUndefined()
  })
})
