import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createTestDb } from '@/db/__tests__/testDb'
import { stripComments, walk } from '@/__tests__/sweep'
import { addAdminUser, removeAdminUser } from '../admin-users'
import { audit, loginHistory } from '../audit'
import { createSession, endSession, lookupSession } from '../sessions'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const NOW = new Date('2026-10-03T08:00:00Z')
const plus = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000)

describe('loginHistory', () => {
  it('derives how each session ended and mixes in failed tries and locks, newest first', async () => {
    const a = await addAdminUser(ctx.db, { phone: '09120000001', name: 'الف' }, plus(-100))
    const b = await addAdminUser(ctx.db, { phone: '09120000002', name: 'ب' }, plus(-100))
    await createSession(ctx.db, a.id, plus(-20))                                   // expired at -8
    const loggedOut = await createSession(ctx.db, a.id, plus(-5))
    await endSession(ctx.db, (await lookupSession(ctx.db, loggedOut.token, plus(-5)))!.sessionId, plus(-4))
    await createSession(ctx.db, b.id, plus(-3))                                    // removed at -2
    await removeAdminUser(ctx.db, '09120000002', plus(-2))
    await audit(ctx.db, { action: 'login_failed', at: plus(-1.5), actorAdminId: a.id })
    await audit(ctx.db, { action: 'login_locked', at: plus(-1.4), actorAdminId: a.id })
    await createSession(ctx.db, a.id, plus(-1))                                    // still open
    await audit(ctx.db, { action: 'login_failed', at: plus(-24 * 31), actorAdminId: a.id })   // outside 30 days

    const rows = await loginHistory(ctx.db, plus(-24 * 30), NOW)
    expect(rows).toEqual([
      { kind: 'session', name: 'الف', startedAt: plus(-1), endedAt: null, end: 'open' },
      { kind: 'locked', name: 'الف', at: plus(-1.4) },
      { kind: 'failed', name: 'الف', at: plus(-1.5) },
      { kind: 'session', name: 'ب', startedAt: plus(-3), endedAt: plus(-2), end: 'removed' },
      { kind: 'session', name: 'الف', startedAt: plus(-5), endedAt: plus(-4), end: 'logout' },
      { kind: 'session', name: 'الف', startedAt: plus(-20), endedAt: plus(-8), end: 'expired' },
    ])
  })
})

describe('audit_log is append-only', () => {
  it('no file under src/ or scripts/ updates or deletes it', () => {
    const files = [...walk(join(process.cwd(), 'src')), ...walk(join(process.cwd(), 'scripts'))]
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__'))
    const offenders = files.filter((f) => /\.(update|delete)\(\s*auditLog\b/.test(stripComments(readFileSync(f, 'utf8'))))
    expect(offenders.map((f) => relative(process.cwd(), f))).toEqual([])
  })
})
