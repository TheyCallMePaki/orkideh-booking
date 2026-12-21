import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { auditLog, adminSessions } from '@/modules/booking/schema'
import { RepoError } from '@/modules/booking/repo/pg-error'
import type { Db } from '@/modules/booking/types'
import { activeAdminByPhone, addAdminUser, listAdminUsers, removeAdminUser } from '../admin-users'
import { createDevice, knownDevice } from '../devices'
import { createSession, lookupSession } from '../sessions'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const NOW = new Date('2026-10-03T08:00:00Z')
const plus = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

describe('the staff list', () => {
  it('adds a normalised number and records it with no actor (the server CLI)', async () => {
    const r = await addAdminUser(ctx.db, { phone: '0912 000 0001', name: '  منشی آزمایشی ' }, NOW)
    expect(r).toMatchObject({ phone: '+989120000001', name: 'منشی آزمایشی', restored: false })
    expect(await activeAdminByPhone(ctx.db, '+989120000001')).toEqual({ id: r.id, name: 'منشی آزمایشی' })
    const audits = await ctx.db.select().from(auditLog)
    expect(audits.map((a) => [a.action, a.actorAdminId, a.subjectType, a.subjectId])).toEqual([['admin_added', null, 'admin_user', r.id]])
  })

  it('refuses a malformed number, an empty or long name, and a number already on the list', async () => {
    await expect(addAdminUser(ctx.db, { phone: '12345', name: 'x' }, NOW)).rejects.toBeInstanceOf(RepoError)
    await expect(addAdminUser(ctx.db, { phone: '09120000001', name: '   ' }, NOW)).rejects.toBeInstanceOf(RepoError)
    await expect(addAdminUser(ctx.db, { phone: '09120000001', name: 'x'.repeat(121) }, NOW)).rejects.toBeInstanceOf(RepoError)
    await addAdminUser(ctx.db, { phone: '09120000001', name: 'الف' }, NOW)
    await expect(addAdminUser(ctx.db, { phone: '+989120000001', name: 'ب' }, NOW)).rejects.toThrow('این شماره در فهرست کارکنان هست')
  })

  it('removes a number: its sessions end and its browsers are forgotten at once, the row stays, the removal is recorded', async () => {
    const r = await addAdminUser(ctx.db, { phone: '09120000001', name: 'الف' }, NOW)
    const { token } = await createSession(ctx.db, r.id, NOW)
    const browser = await createDevice(ctx.db, r.id, NOW)
    expect(await removeAdminUser(ctx.db, '09120000001', plus(1))).toEqual({ name: 'الف', endedSessions: 1, revokedDevices: 1 })
    expect(await lookupSession(ctx.db, token, plus(2))).toBeNull()
    expect(await knownDevice(ctx.db, [browser.token], r.id, plus(2))).toBeNull()
    expect(await activeAdminByPhone(ctx.db, '+989120000001')).toBeNull()
    const [session] = await ctx.db.select().from(adminSessions)
    expect(session.endReason).toBe('removed')
    const actions = (await ctx.db.select().from(auditLog).orderBy(auditLog.id)).map((a) => a.action)
    expect(actions).toEqual(['admin_added', 'admin_removed'])
    await expect(removeAdminUser(ctx.db, '09120000001', plus(3))).rejects.toThrow('این شماره در فهرست کارکنان نیست')
  })

  // CONTEXT §Engineering rulings: every write goes through sanitisePgError; drizzle's message carries the bound phone.
  it('never lets a driver error out of a removal, since its message carries the number', async () => {
    const failing = { transaction: async () => { throw new Error('Failed query: update "admin_users" params: +989120000001') } } as unknown as Db
    const err = await removeAdminUser(failing, '09120000001', NOW).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(RepoError)
    expect((err as Error).message).not.toContain('+98912')
  })

  it('restores a removed number under the same row, with the new name', async () => {
    const first = await addAdminUser(ctx.db, { phone: '09120000001', name: 'الف' }, NOW)
    await removeAdminUser(ctx.db, '09120000001', plus(1))
    const again = await addAdminUser(ctx.db, { phone: '09120000001', name: 'ب' }, plus(2))
    expect(again).toMatchObject({ id: first.id, name: 'ب', restored: true })
  })

  it('lists active staff with their last login, removed staff left out', async () => {
    const a = await addAdminUser(ctx.db, { phone: '09120000001', name: 'الف' }, NOW)
    await addAdminUser(ctx.db, { phone: '09120000002', name: 'ب' }, NOW)
    await addAdminUser(ctx.db, { phone: '09120000003', name: 'پ' }, NOW)
    await removeAdminUser(ctx.db, '09120000003', NOW)
    await createSession(ctx.db, a.id, plus(5))
    await createSession(ctx.db, a.id, plus(50))
    const list = await listAdminUsers(ctx.db)
    expect(list.map((u) => [u.name, u.phone, u.lastLoginAt])).toEqual([
      ['الف', '+989120000001', plus(50)],
      ['ب', '+989120000002', null],
    ])
  })
})
