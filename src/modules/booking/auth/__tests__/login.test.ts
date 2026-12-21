import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { createTestDb } from '@/db/__tests__/testDb'
import { RecordingNotifier } from '@/modules/booking/notify'
import { DEFAULT_SETTINGS } from '@/modules/booking/config'
import { adminCodeRequests, adminDevices, adminSessions, auditLog, errorLog, otpChallenges } from '@/modules/booking/schema'
import { requestOtp } from '@/modules/booking/otp/challenge'
import { recordError, type HandledFailure, type ReportFailure } from '@/modules/booking/repo/error-log'
import { addAdminUser, removeAdminUser } from '../admin-users'
import { isLocked, logout, requestAdminCode, verifyAdminCode, type LoginClient } from '../login'
import { lookupSession } from '../sessions'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

const TZ = 'Asia/Tehran'
const NOW = new Date('2026-10-03T05:00:00Z') // 08:30 Tehran
const plus = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)
const STAFF = '09120000001'
const UNKNOWN = '09129999999'
/** A browser no staff member has logged in on, at a made-up documentation address (RFC 5737). */
const NEW_BROWSER: LoginClient = { deviceTokens: [], ip: '198.51.100.23' }

function setup() {
  const notifier = new RecordingNotifier()
  const reported: [HandledFailure, string][] = []
  const report: ReportFailure = (f, s) => { reported.push([f, s]) }
  return { notifier, reported, deps: { notifier, tz: TZ, report } }
}

async function staff() { return addAdminUser(ctx.db, { phone: STAFF, name: 'منشی آزمایشی' }, plus(-3600)) }

/** Requests a code for the staff number and sends it; returns the challenge id and the code. */
async function codeFor(
  deps: ReturnType<typeof setup>['deps'],
  notifier: RecordingNotifier,
  at: Date,
  client: LoginClient = NEW_BROWSER,
) {
  const r = await requestAdminCode(ctx.db, deps, STAFF, client, at)
  if (!r.send) throw new Error('expected a real challenge')
  await r.send()
  return { challengeId: r.challengeId, code: notifier.sent.at(-1)!.params.code }
}
const wrongOf = (code: string) => (code === '000000' ? '000001' : '000000')

/** Logs the staff number in from a new browser, which becomes known; returns that browser. */
async function knownBrowser(deps: ReturnType<typeof setup>['deps'], notifier: RecordingNotifier, at: Date): Promise<LoginClient> {
  const r = await verifyAdminCode(ctx.db, deps, await codeFor(deps, notifier, at), NEW_BROWSER, new Date(at.getTime() + 1000))
  if (!r.ok || !r.deviceToken) throw new Error('expected a login that adds a browser')
  return { deviceTokens: [r.deviceToken], ip: '203.0.113.7' }
}

describe('requestAdminCode', () => {
  it('sends a known number a code, and answers an unknown one the same way with no SMS', async () => {
    await staff()
    const { notifier, deps } = setup()
    const known = await requestAdminCode(ctx.db, deps, STAFF, NEW_BROWSER, NOW)
    const unknown = await requestAdminCode(ctx.db, deps, UNKNOWN, NEW_BROWSER, NOW)
    expect(Object.keys(known).sort()).toEqual(Object.keys(unknown).sort())
    expect(known.challengeId).toMatch(/^[0-9a-f-]{36}$/)
    expect(unknown.challengeId).toMatch(/^[0-9a-f-]{36}$/)
    expect(unknown.send).toBeNull()
    expect(notifier.sent).toHaveLength(0) // nothing goes out before the reply
    await known.send!()
    expect(notifier.sent).toEqual([{ to: '+989120000001', kind: 'otp', params: { code: expect.stringMatching(/^\d{6}$/) } }])
    const rows = await ctx.db.select().from(otpChallenges)
    expect(rows.map((r) => [r.phone, r.purpose, r.deviceId])).toEqual([['+989120000001', 'admin_login', null]])
    const audits = await ctx.db.select().from(auditLog).orderBy(auditLog.id)
    expect(audits.map((a) => [a.action, a.ip])).toEqual([['admin_added', null], ['login_code_requested', '198.51.100.23']])
    // Both asked from a browser the panel does not know: both are in the log, the stranger too.
    const logged = await ctx.db.select().from(adminCodeRequests).orderBy(adminCodeRequests.phone)
    expect(logged.map((l) => [l.phone, l.ip, l.adminUserId !== null, l.count])).toEqual([
      ['+989120000001', '198.51.100.23', true, 1],
      ['+989129999999', '198.51.100.23', false, 1],
    ])
  })

  it('refuses a malformed number with the booking flow\'s message, and writes nothing', async () => {
    const { deps } = setup()
    await expect(requestAdminCode(ctx.db, deps, '12345', NEW_BROWSER, NOW)).rejects.toThrow('شماره موبایل معتبر نیست')
    expect(await ctx.db.select().from(adminCodeRequests)).toHaveLength(0)
  })

  it('answers a double tap from her known browser with the live challenge and sends nothing more', async () => {
    await staff()
    const { notifier, deps } = setup()
    const mine = await knownBrowser(deps, notifier, NOW)
    const first = await codeFor(deps, notifier, plus(2), mine)
    const again = await requestAdminCode(ctx.db, deps, STAFF, mine, plus(10))
    expect(again).toEqual({ challengeId: first.challengeId, send: null })
    expect(notifier.sent).toHaveLength(2)
  })

  // CONTEXT §Admin and security: an unknown number gets a byte-identical response. A repeated id
  // for a staff number and two fresh ones for an unknown number would tell a stranger which is which.
  it('gives a stranger who asks twice no way to tell a staff number from an unknown one', async () => {
    await staff()
    const { notifier, deps } = setup()
    const known = [await requestAdminCode(ctx.db, deps, STAFF, NEW_BROWSER, NOW), await requestAdminCode(ctx.db, deps, STAFF, NEW_BROWSER, plus(10))]
    const unknown = [await requestAdminCode(ctx.db, deps, UNKNOWN, NEW_BROWSER, NOW), await requestAdminCode(ctx.db, deps, UNKNOWN, NEW_BROWSER, plus(10))]
    expect(known[1].challengeId).not.toBe(known[0].challengeId)
    expect(unknown[1].challengeId).not.toBe(unknown[0].challengeId)
    expect([known[1].send, unknown[1].send]).toEqual([null, null])
    expect(notifier.sent).toHaveLength(0)
  })

  it('stops at 10 codes a number a day, with the same answer', async () => {
    await staff()
    const { notifier, deps } = setup()
    for (let i = 0; i < 10; i++) await codeFor(deps, notifier, plus(i * 61))
    const eleventh = await requestAdminCode(ctx.db, deps, STAFF, NEW_BROWSER, plus(10 * 61))
    expect(eleventh.send).toBeNull()
    expect(await ctx.db.select().from(otpChallenges)).toHaveLength(10)
  })

  // PGlite runs every command on one queue, so this cannot prove the ceiling race-free under
  // concurrent Postgres backends (CONTEXT §Concurrency); it guards against a regression to a
  // read-then-write outside the global lock. The race-freedom rests on the lock in issueChallenge.
  it('stops at 50 admin codes a day site-wide, raced, and reports the ceiling', async () => {
    const { notifier, deps, reported } = setup()
    const filler = Array.from({ length: 49 }, (_, i) => ({
      phone: `+98912100${String(i).padStart(4, '0')}`, purpose: 'admin_login', codeHash: 'a'.repeat(64),
      salt: 's'.repeat(32), expiresAt: plus(300), createdAt: plus(-60),
    }))
    await ctx.db.insert(otpChallenges).values(filler)
    for (const n of ['09120000001', '09120000002', '09120000003']) await addAdminUser(ctx.db, { phone: n, name: n }, plus(-3600))
    const results = await Promise.all(['09120000001', '09120000002', '09120000003'].map((n) => requestAdminCode(ctx.db, deps, n, NEW_BROWSER, NOW)))
    expect(results.filter((r) => r.send !== null)).toHaveLength(1)
    expect(reported.filter(([f]) => f === 'daily_ceiling')).toHaveLength(2)
    expect(notifier.sent).toHaveLength(0)
  })

  it('answers the same when the code-request log cannot be written', async () => {
    await staff()
    const { deps } = setup()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await ctx.db.execute(sql`ALTER TABLE admin_code_requests RENAME TO admin_code_requests_gone`)
    try {
      const unknown = await requestAdminCode(ctx.db, deps, UNKNOWN, NEW_BROWSER, NOW)
      const known = await requestAdminCode(ctx.db, deps, STAFF, NEW_BROWSER, NOW)
      expect(unknown).toEqual({ challengeId: expect.stringMatching(/^[0-9a-f-]{36}$/), send: null })
      expect(known.send).not.toBeNull()
      expect(spy).toHaveBeenCalledWith('admin code log failed:', expect.any(String))
    } finally {
      await ctx.db.execute(sql`ALTER TABLE admin_code_requests_gone RENAME TO admin_code_requests`)
    }
  })
})

describe('verifyAdminCode', () => {
  it('logs in with the right code: a session, login_succeeded, and the new browser becomes known', async () => {
    const u = await staff()
    const { notifier, deps } = setup()
    const c = await codeFor(deps, notifier, NOW)
    const r = await verifyAdminCode(ctx.db, deps, c, NEW_BROWSER, plus(30))
    if (!r.ok) throw new Error('expected a login')
    expect(await lookupSession(ctx.db, r.token, plus(31))).toMatchObject({ adminUserId: u.id })
    expect(r.deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await ctx.db.select().from(adminDevices)).toHaveLength(1)
    const succeeded = (await ctx.db.select().from(auditLog)).filter((a) => a.action === 'login_succeeded')
    expect(succeeded.map((a) => [a.actorAdminId, a.ip])).toEqual([[u.id, '198.51.100.23']])
  })

  // A burned code is a locked number too: five wrong guesses on one code are five failures inside
  // its five minutes, so "burned" is covered by "locked" here and by challenge.test.ts below it.
  it('gives one answer for wrong, made-up, expired, locked and removed', async () => {
    await staff()
    const { notifier, deps } = setup()
    const outcomes: unknown[] = []
    const a = await codeFor(deps, notifier, NOW)
    outcomes.push(await verifyAdminCode(ctx.db, deps, { ...a, code: wrongOf(a.code) }, NEW_BROWSER, plus(1)))  // wrong: failure 1
    outcomes.push(await verifyAdminCode(ctx.db, deps, { challengeId: '00000000-0000-4000-8000-000000000000', code: '123456' }, NEW_BROWSER, plus(2)))
    outcomes.push(await verifyAdminCode(ctx.db, deps, a, NEW_BROWSER, plus(5 * 60 + 1)))                        // expired
    const b = await codeFor(deps, notifier, plus(5 * 60 + 2))
    for (let i = 0; i < 4; i++) await verifyAdminCode(ctx.db, deps, { ...b, code: wrongOf(b.code) }, NEW_BROWSER, plus(5 * 60 + 3 + i)) // failures 2–5
    outcomes.push(await verifyAdminCode(ctx.db, deps, b, NEW_BROWSER, plus(5 * 60 + 10)))                       // the right code, locked
    const c = await codeFor(deps, notifier, plus(25 * 60))                                                     // the lock has lifted
    await removeAdminUser(ctx.db, STAFF, plus(25 * 60 + 1))
    outcomes.push(await verifyAdminCode(ctx.db, deps, c, NEW_BROWSER, plus(25 * 60 + 2)))                       // removed
    for (const o of outcomes) expect(o).toEqual({ ok: false })
  })

  it('never logs anyone in with a booking code', async () => {
    await staff()
    const notifier = new RecordingNotifier()
    const r = await requestOtp(ctx.db, { notifier, settings: { ...DEFAULT_SETTINGS }, tz: TZ }, STAFF, NOW)
    const out = await verifyAdminCode(ctx.db, {}, { challengeId: r.challengeId, code: notifier.sent[0].params.code }, NEW_BROWSER, plus(1))
    expect(out).toEqual({ ok: false })
  })

  it('locks the number after 5 wrong guesses in 15 minutes, refuses even the right code, then lifts', async () => {
    const u = await staff()
    const { notifier, deps, reported } = setup()
    const a = await codeFor(deps, notifier, NOW)
    const b = await codeFor(deps, notifier, plus(61))
    for (let i = 0; i < 5; i++) await verifyAdminCode(ctx.db, deps, { ...a, code: wrongOf(a.code) }, NEW_BROWSER, plus(62 + i))
    expect(await isLocked(ctx.db, u.id, null, plus(70))).toBe(true)
    expect(reported).toEqual([['login_locked', 'admin_login']])
    expect(await verifyAdminCode(ctx.db, deps, b, NEW_BROWSER, plus(71))).toEqual({ ok: false })
    expect((await requestAdminCode(ctx.db, deps, STAFF, NEW_BROWSER, plus(130))).send).toBeNull()
    const after = plus(66 + 15 * 60 + 1)
    expect(await isLocked(ctx.db, u.id, null, after)).toBe(false)
    const c = await codeFor(deps, notifier, after)
    expect((await verifyAdminCode(ctx.db, deps, c, NEW_BROWSER, plus(66 + 15 * 60 + 2))).ok).toBe(true)
  })

  it('in production with no AUTH_SECRET: no code, no session, one error-log row', async () => {
    await staff()
    const notifier = new RecordingNotifier()
    const report: ReportFailure = (failure, source) => recordError(ctx.db, { source, kind: failure }, NOW)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('AUTH_SECRET', '')
    const r = await requestAdminCode(ctx.db, { notifier, tz: TZ, report }, STAFF, NEW_BROWSER, NOW)
    expect(r.send).toBeNull()
    expect(notifier.sent).toHaveLength(0)
    expect((await ctx.db.select().from(errorLog)).map((e) => [e.source, e.kind, e.count]))
      .toEqual([['otp:admin_login', 'auth_secret_missing', 1]])
    expect(await verifyAdminCode(ctx.db, { report }, { challengeId: r.challengeId, code: '123456' }, NEW_BROWSER, plus(1))).toEqual({ ok: false })
    expect(await ctx.db.select().from(adminSessions)).toHaveLength(0)
  })
})

// Spec 4b §4.6, the lockout fix: her known browsers count apart from every other browser.
describe('browser counts', () => {
  it('a stranger\'s guesses lock only the browsers she has never used', async () => {
    const u = await staff()
    const { notifier, deps } = setup()
    const mine = await knownBrowser(deps, notifier, NOW)
    const [{ id: deviceId }] = await ctx.db.select({ id: adminDevices.id }).from(adminDevices)
    const theirs = await codeFor(deps, notifier, plus(61))     // the SMS goes to her phone; he guesses
    for (let i = 0; i < 5; i++) await verifyAdminCode(ctx.db, deps, { ...theirs, code: wrongOf(theirs.code) }, NEW_BROWSER, plus(62 + i))
    expect(await isLocked(ctx.db, u.id, null, plus(70))).toBe(true)
    expect(await isLocked(ctx.db, u.id, deviceId, plus(70))).toBe(false)
    const c = await codeFor(deps, notifier, plus(71), mine)
    expect(await verifyAdminCode(ctx.db, deps, c, mine, plus(72))).toMatchObject({ ok: true, deviceToken: null })
    expect(await ctx.db.select().from(adminDevices)).toHaveLength(1)
  })

  it('a stranger who spends the number\'s 10 codes and the site-wide 50 leaves her known browser its own', async () => {
    await staff()
    const { notifier, deps } = setup()
    const mine = await knownBrowser(deps, notifier, NOW)                       // code 1 of the shared count
    for (let i = 1; i < 10; i++) await codeFor(deps, notifier, plus(i * 61))  // codes 2–10
    expect((await requestAdminCode(ctx.db, deps, STAFF, NEW_BROWSER, plus(10 * 61))).send).toBeNull()
    const filler = Array.from({ length: 40 }, (_, i) => ({
      phone: `+98912100${String(i).padStart(4, '0')}`, purpose: 'admin_login', codeHash: 'a'.repeat(64),
      salt: 's'.repeat(32), expiresAt: plus(300), createdAt: plus(-60),
    }))
    await ctx.db.insert(otpChallenges).values(filler)                          // with the 10 above, 50 today
    expect((await requestAdminCode(ctx.db, deps, STAFF, mine, plus(11 * 61))).send).not.toBeNull()
  })

  it('writes a request from a new browser to the log, and none from a known one', async () => {
    await staff()
    const { notifier, deps } = setup()
    const mine = await knownBrowser(deps, notifier, NOW)              // one row: her number, a new browser
    await requestAdminCode(ctx.db, deps, STAFF, mine, plus(61))
    await requestAdminCode(ctx.db, deps, UNKNOWN, NEW_BROWSER, plus(62))
    await requestAdminCode(ctx.db, deps, UNKNOWN, NEW_BROWSER, plus(63))
    const rows = await ctx.db.select().from(adminCodeRequests).orderBy(adminCodeRequests.phone)
    expect(rows.map((r) => [r.phone, r.count])).toEqual([['+989120000001', 1], ['+989129999999', 2]])
  })
})

describe('logout', () => {
  it('ends the session once and records it once', async () => {
    const u = await staff()
    const { notifier, deps } = setup()
    const r = await verifyAdminCode(ctx.db, deps, await codeFor(deps, notifier, NOW), NEW_BROWSER, plus(1))
    if (!r.ok) throw new Error('expected a login')
    const session = (await lookupSession(ctx.db, r.token, plus(2)))!
    await logout(ctx.db, session, plus(3))
    await logout(ctx.db, session, plus(4))
    expect(await lookupSession(ctx.db, r.token, plus(5))).toBeNull()
    const logouts = (await ctx.db.select().from(auditLog)).filter((a) => a.action === 'logout')
    expect(logouts.map((a) => a.actorAdminId)).toEqual([u.id])
  })
})
