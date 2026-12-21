import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { eq, isNull } from 'drizzle-orm'
import { createTestDb } from '@/db/__tests__/testDb'
import { adminCodeRequests, adminUsers } from '@/modules/booking/schema'
import { zonedTimeToUtc } from '@/modules/booking/time/clock'
import { codeRequestLog, logCodeRequest } from '../code-log'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const TZ = 'Asia/Tehran'
const NOW = new Date('2026-10-03T05:00:00Z') // 08:30 Tehran
const plus = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const DAY = zonedTimeToUtc('2026-10-03', 0, TZ)
const DAY_MS = 86_400_000
const IP = '198.51.100.23' // made-up documentation addresses (RFC 5737)
const log = (phone: string, ip: string | null, at: Date, adminUserId: string | null = null) =>
  logCodeRequest(ctx.db, { phone, ip, adminUserId }, at, TZ)

// Spec 4b §3.1: bounded, short-lived, one row per day, number and IP.
describe('the code-request log', () => {
  it('adds repeats of one number and IP in a day to one row, and starts again the next day', async () => {
    await log('+989129999999', IP, NOW)
    await log('+989129999999', IP, plus(5))
    await log('+989129999999', null, plus(6))
    await log('+989129999999', IP, plus(16 * 60)) // 00:30 the next day, Tehran
    const rows = await ctx.db.select().from(adminCodeRequests).orderBy(adminCodeRequests.id)
    expect(rows.map((r) => [r.day.getTime(), r.ip, r.count, r.lastAt.getTime()])).toEqual([
      [DAY.getTime(), IP, 2, plus(5).getTime()],
      [DAY.getTime(), null, 1, plus(6).getTime()],
      [DAY.getTime() + DAY_MS, IP, 1, plus(16 * 60).getTime()],
    ])
  })

  it('past 500 rows a day counts the rest in the one row with no number and no IP', async () => {
    const filler = Array.from({ length: 500 }, (_, i) => ({
      day: DAY, phone: `+98912100${String(i).padStart(4, '0')}`, ip: IP, firstAt: NOW, lastAt: NOW,
    }))
    await ctx.db.insert(adminCodeRequests).values(filler)
    await log('+989129999999', IP, plus(1))
    await log('+989129999998', '203.0.113.9', plus(2))
    await log('+989121000007', IP, plus(3)) // a pair already written still counts in its own row
    const rows = await ctx.db.select().from(adminCodeRequests)
    expect(rows).toHaveLength(501)
    expect(rows.find((r) => r.phone === null)).toMatchObject({ ip: null, adminUserId: null, count: 2 })
    expect(rows.find((r) => r.phone === '+989121000007')?.count).toBe(2)
  })

  it('deletes rows older than 30 days when it writes a new one', async () => {
    const old = { phone: '+989129999999', ip: IP, firstAt: NOW, lastAt: NOW }
    await ctx.db.insert(adminCodeRequests).values([
      { ...old, day: new Date(DAY.getTime() - 31 * DAY_MS) },
      { ...old, day: new Date(DAY.getTime() - 30 * DAY_MS) },
    ])
    await log('+989129999998', IP, NOW)
    const days = (await ctx.db.select().from(adminCodeRequests).orderBy(adminCodeRequests.day)).map((r) => r.day.getTime())
    expect(days).toEqual([DAY.getTime() - 30 * DAY_MS, DAY.getTime()])
  })

  // 4b review M3: a stranger's number and IP outlived the 30 days whenever nobody new asked, because
  // only a new row pruned. A repeat and a counted-only request prune too.
  it('deletes rows older than 30 days on a repeat and on a counted-only request too', async () => {
    const stale = { phone: '+989129999997', ip: IP, firstAt: NOW, lastAt: NOW, day: new Date(DAY.getTime() - 31 * DAY_MS) }
    await log('+989129999998', IP, NOW)
    await ctx.db.insert(adminCodeRequests).values(stale)
    await log('+989129999998', IP, plus(1)) // a repeat: bumps today's row
    expect(await ctx.db.select().from(adminCodeRequests).where(eq(adminCodeRequests.phone, stale.phone))).toEqual([])

    await ctx.db.insert(adminCodeRequests).values(stale)
    const filler = Array.from({ length: 499 }, (_, i) => ({
      day: DAY, phone: `+98912100${String(i).padStart(4, '0')}`, ip: IP, firstAt: NOW, lastAt: NOW,
    }))
    await ctx.db.insert(adminCodeRequests).values(filler)
    await log('+989129999996', IP, plus(2)) // today is full: only counted
    expect(await ctx.db.select().from(adminCodeRequests).where(eq(adminCodeRequests.phone, stale.phone))).toEqual([])
    expect((await ctx.db.select().from(adminCodeRequests).where(isNull(adminCodeRequests.phone)))[0]?.count).toBe(1)
  })

  it('lists newest day first, a staff number by name, the counted-only row last in its day', async () => {
    const [u] = await ctx.db.insert(adminUsers).values({ phone: '+989120000001', name: 'منشی آزمایشی' }).returning()
    await log('+989129999999', IP, plus(-24 * 60)) // the day before
    await log('+989120000001', '192.0.2.61', NOW, u.id)
    await ctx.db.insert(adminCodeRequests).values({ day: DAY, phone: null, ip: null, count: 7, firstAt: plus(1), lastAt: plus(9) })
    await log('+989129999998', IP, plus(2))
    const rows = await codeRequestLog(ctx.db, plus(-30 * 24 * 60), TZ)
    expect(rows.map((r) => [r.phone, r.ip, r.name, r.count])).toEqual([
      ['+989129999998', IP, null, 1],
      ['+989120000001', '192.0.2.61', 'منشی آزمایشی', 1],
      [null, null, null, 7],
      ['+989129999999', IP, null, 1],
    ])
  })
})
