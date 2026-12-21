import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import {
  adminCodeRequests, adminDevices, adminSessions, adminUsers, auditLog, errorLog, otpChallenges,
} from '@/modules/booking/schema'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const NOW = new Date('2026-10-03T08:00:00Z')
const HOUR_LATER = new Date('2026-10-03T09:00:00Z')

async function staff(phone = '+989120000001') {
  const [u] = await ctx.db.insert(adminUsers).values({ phone, name: 'منشی آزمایشی' }).returning()
  return u
}

describe('the phase 4b tables', () => {
  it('keeps one staff row per phone', async () => {
    await staff()
    await expect(staff()).rejects.toThrow()
  })

  it('ends a session only as logout or removed, and with its time', async () => {
    const u = await staff()
    const base = { adminUserId: u.id, createdAt: NOW, expiresAt: HOUR_LATER }
    await ctx.db.insert(adminSessions).values({ ...base, tokenHash: 'a'.repeat(64) })
    await ctx.db.insert(adminSessions).values({ ...base, tokenHash: 'b'.repeat(64), endedAt: NOW, endReason: 'logout' })
    await expect(ctx.db.insert(adminSessions).values({ ...base, tokenHash: 'c'.repeat(64), endedAt: NOW, endReason: 'expired' })).rejects.toThrow()
    await expect(ctx.db.insert(adminSessions).values({ ...base, tokenHash: 'd'.repeat(64), endReason: 'logout' })).rejects.toThrow()
    await expect(ctx.db.insert(adminSessions).values({ ...base, tokenHash: 'a'.repeat(64) })).rejects.toThrow()
  })

  it('appends audit rows with or without an actor', async () => {
    const u = await staff()
    await ctx.db.insert(auditLog).values({ at: NOW, action: 'admin_added', subjectType: 'admin_user', subjectId: u.id })
    await ctx.db.insert(auditLog).values({ at: NOW, action: 'login_failed', actorAdminId: u.id })
    const rows = await ctx.db.select().from(auditLog).orderBy(auditLog.id)
    expect(rows.map((r) => [r.action, r.actorAdminId, r.ip])).toEqual([['admin_added', null, null], ['login_failed', u.id, null]])
  })

  it('keeps one error row per hour, source and kind', async () => {
    const row = { hour: NOW, source: '/app/nobat/[slug]/page', kind: 'render:TypeError', firstAt: NOW, lastAt: NOW }
    await ctx.db.insert(errorLog).values(row)
    await expect(ctx.db.insert(errorLog).values(row)).rejects.toThrow()
    await ctx.db.insert(errorLog).values({ ...row, hour: HOUR_LATER })
  })

  it('accepts the two OTP purposes and refuses any other', async () => {
    const row = { phone: '+989120000001', codeHash: 'a'.repeat(64), salt: 's'.repeat(32), expiresAt: NOW, createdAt: NOW }
    await ctx.db.insert(otpChallenges).values({ ...row, purpose: 'booking' })
    await ctx.db.insert(otpChallenges).values({ ...row, purpose: 'admin_login' })
    await expect(ctx.db.insert(otpChallenges).values({ ...row, purpose: 'admin' })).rejects.toThrow()
  })

  it('keeps one known browser per token, and a challenge and an audit row can name only a real one', async () => {
    const u = await staff()
    const device = { adminUserId: u.id, tokenHash: 'e'.repeat(64), createdAt: NOW, lastUsedAt: NOW }
    const [d] = await ctx.db.insert(adminDevices).values(device).returning()
    await expect(ctx.db.insert(adminDevices).values(device)).rejects.toThrow()
    const challenge = { phone: '+989120000001', purpose: 'admin_login', codeHash: 'a'.repeat(64), salt: 's'.repeat(32), expiresAt: NOW, createdAt: NOW }
    await ctx.db.insert(otpChallenges).values({ ...challenge, deviceId: d.id })
    await ctx.db.insert(auditLog).values({ at: NOW, action: 'login_failed', actorAdminId: u.id, deviceId: d.id })
    const madeUp = '00000000-0000-4000-8000-000000000000'
    await expect(ctx.db.insert(otpChallenges).values({ ...challenge, deviceId: madeUp })).rejects.toThrow()
    await expect(ctx.db.insert(auditLog).values({ at: NOW, action: 'login_failed', deviceId: madeUp })).rejects.toThrow()
  })

  it('keeps one code-request row per day, number and IP, an unknown IP and the counted-only row included', async () => {
    const row = { day: NOW, phone: '+989120000009', ip: '198.51.100.23', firstAt: NOW, lastAt: NOW }
    for (const r of [row, { ...row, ip: null }, { ...row, phone: null, ip: null }]) {
      await ctx.db.insert(adminCodeRequests).values(r)
      await expect(ctx.db.insert(adminCodeRequests).values(r)).rejects.toThrow()
    }
    await ctx.db.insert(adminCodeRequests).values({ ...row, day: HOUR_LATER })
    expect(await ctx.db.select().from(adminCodeRequests)).toHaveLength(4)
  })
})
