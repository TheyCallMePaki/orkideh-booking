import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDb } from '@/db/__tests__/testDb'
import { adminSessions, adminUsers } from '@/modules/booking/schema'
import { createSession, endAllSessions, endSession, lookupSession, sessionLookupQuery } from '../sessions'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })
afterEach(() => { vi.unstubAllEnvs() })

const NOW = new Date('2026-10-03T08:00:00Z')
const plus = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)
const TWELVE_HOURS = 12 * 3600

async function staff(phone = '+989120000001', name = 'منشی آزمایشی') {
  const [u] = await ctx.db.insert(adminUsers).values({ phone, name }).returning()
  return u
}

describe('sessions', () => {
  it('creates a 12-hour session and finds it by its token', async () => {
    const u = await staff()
    const s = await createSession(ctx.db, u.id, NOW)
    expect(s.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(s.expiresAt).toEqual(plus(TWELVE_HOURS))
    expect(await lookupSession(ctx.db, s.token, plus(60))).toMatchObject({ adminUserId: u.id, name: 'منشی آزمایشی' })
  })

  it('never stores the token itself, in any column', async () => {
    const u = await staff()
    const { token } = await createSession(ctx.db, u.id, NOW)
    const rows = await ctx.db.select().from(adminSessions)
    expect(JSON.stringify(rows)).not.toContain(token)
  })

  it('refuses one second past the expiry, and accepts one second before', async () => {
    const u = await staff()
    const { token } = await createSession(ctx.db, u.id, NOW)
    expect(await lookupSession(ctx.db, token, plus(TWELVE_HOURS - 1))).not.toBeNull()
    expect(await lookupSession(ctx.db, token, plus(TWELVE_HOURS))).toBeNull()
    expect(await lookupSession(ctx.db, token, plus(TWELVE_HOURS + 1))).toBeNull()
  })

  it('puts every condition in the query itself, with no bare Date bound', () => {
    const { sql, params } = sessionLookupQuery(ctx.db, 'a'.repeat(64), NOW).toSQL()
    expect(sql).toMatch(/"admin_sessions"\."token_hash" = \$\d/)
    expect(sql).toMatch(/"admin_sessions"\."expires_at" > \$\d/)
    expect(sql).toMatch(/"admin_sessions"\."ended_at" is null/i)
    expect(sql).toMatch(/"admin_users"\."removed_at" is null/i)
    expect(params.some((p) => p instanceof Date)).toBe(false)
  })

  it('refuses a malformed token and an unknown one', async () => {
    expect(await lookupSession(ctx.db, 'not-a-token', NOW)).toBeNull()
    expect(await lookupSession(ctx.db, 'A'.repeat(43), NOW)).toBeNull()
  })

  it('ends one session once, as a logout', async () => {
    const u = await staff()
    const { token } = await createSession(ctx.db, u.id, NOW)
    const live = await lookupSession(ctx.db, token, NOW)
    expect(await endSession(ctx.db, live!.sessionId, plus(60))).toBe(true)
    expect(await endSession(ctx.db, live!.sessionId, plus(61))).toBe(false)
    expect(await lookupSession(ctx.db, token, plus(62))).toBeNull()
    const [row] = await ctx.db.select().from(adminSessions)
    expect(row).toMatchObject({ endedAt: plus(60), endReason: 'logout' })
  })

  it('ends every open session of a user as removed, and leaves expired ones alone', async () => {
    const u = await staff()
    await createSession(ctx.db, u.id, plus(-TWELVE_HOURS - 60))
    await createSession(ctx.db, u.id, NOW)
    await createSession(ctx.db, u.id, plus(10))
    expect(await endAllSessions(ctx.db, u.id, plus(20))).toBe(2)
    const rows = await ctx.db.select().from(adminSessions).where(eq(adminSessions.adminUserId, u.id))
    expect(rows.map((r) => r.endReason).sort()).toEqual([null, 'removed', 'removed'])
  })

  it('refuses a removed user', async () => {
    const u = await staff()
    const { token } = await createSession(ctx.db, u.id, NOW)
    await ctx.db.update(adminUsers).set({ removedAt: NOW }).where(eq(adminUsers.id, u.id))
    expect(await lookupSession(ctx.db, token, plus(1))).toBeNull()
  })

  it('finds nothing in production with no AUTH_SECRET', async () => {
    const u = await staff()
    const { token } = await createSession(ctx.db, u.id, NOW)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('AUTH_SECRET', '')
    expect(await lookupSession(ctx.db, token, plus(1))).toBeNull()
  })
})
