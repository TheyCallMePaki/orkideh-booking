import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import { createTestDb } from '@/db/__tests__/testDb'
import { RecordingNotifier } from '@/modules/booking/notify'
import { DEFAULT_SETTINGS } from '@/modules/booking/config'
import {
  requestOtp, peekChallenge, verifyOtpInTx, challengeInsertSql, issueChallenge, type OtpPurpose,
} from '@/modules/booking/otp/challenge'
import { adminDevices, adminUsers, otpChallenges } from '@/modules/booking/schema'
import { RepoError } from '@/modules/booking/repo/pg-error'
import type { HandledFailure, ReportFailure } from '@/modules/booking/repo/error-log'
import { zonedTimeToUtc } from '@/modules/booking/time/clock'
import type { Notifier } from '@/modules/booking/notify'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const TZ = 'Asia/Tehran'
const NOW = zonedTimeToUtc('2026-09-12', 8 * 60, TZ)
const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)

function deps(over: Partial<typeof DEFAULT_SETTINGS> = {}) {
  const notifier = new RecordingNotifier()
  return { notifier, deps: { notifier, settings: { ...DEFAULT_SETTINGS, ...over }, tz: TZ } }
}

describe('requestOtp', () => {
  it('sends a six-digit code to the normalised phone and returns the challenge', async () => {
    const { notifier, deps: d } = deps()
    const r = await requestOtp(ctx.db, d, '۰۹۱۲ ۱۲۳ ۴۵۶۷', NOW)
    expect(r.challengeId).toMatch(/^[0-9a-f-]{36}$/)
    expect(r.expiresAt).toEqual(later(5 * 60))
    expect(notifier.sent).toHaveLength(1)
    expect(notifier.sent[0]).toMatchObject({ to: '+989121234567', kind: 'otp' })
    expect(notifier.sent[0].params.code).toMatch(/^[0-9]{6}$/)
  })

  it('never stores the code itself', async () => {
    const { notifier, deps: d } = deps()
    await requestOtp(ctx.db, d, '09121234567', NOW)
    const rows = await ctx.db.execute('select code_hash, salt from otp_challenges')
    const row = (rows as unknown as { rows: { code_hash: string; salt: string }[] }).rows?.[0]
      ?? (rows as unknown as { code_hash: string; salt: string }[])[0]
    expect(row.code_hash).not.toContain(notifier.sent[0].params.code)
    expect(row.code_hash).toHaveLength(64)
  })

  it('refuses a malformed phone in Persian and sends nothing', async () => {
    const { notifier, deps: d } = deps()
    await expect(requestOtp(ctx.db, d, '12345', NOW)).rejects.toThrow('شماره موبایل معتبر نیست')
    expect(notifier.sent).toHaveLength(0)
  })

  it('refuses a second code for the same phone inside the cooldown, and allows it after', async () => {
    const { notifier, deps: d } = deps()
    await requestOtp(ctx.db, d, '09121234567', NOW)
    await expect(requestOtp(ctx.db, d, '+98 912 123 4567', later(30))).rejects.toBeInstanceOf(RepoError)
    expect(notifier.sent).toHaveLength(1)
    await expect(requestOtp(ctx.db, d, '09121234567', later(61))).resolves.toBeTruthy()
    expect(notifier.sent).toHaveLength(2)
  })

  // A PgTransaction satisfies `Db`, so nothing at the type level stops a
  // caller handing requestOtp a tx — which would open its own nested
  // transaction with the caller's locks already held and invert the
  // per-phone → global lock order. A programmer error, so a throw is right.
  it('refuses a transaction handle — it must be given the root Db', async () => {
    const { notifier, deps: d } = deps()
    await expect(ctx.db.transaction((tx) => requestOtp(tx, d, '09121234567', NOW)))
      .rejects.toThrow('requestOtp needs a root Db handle, not a transaction')
    expect(notifier.sent).toHaveLength(0)
  })

  it('does not let one phone\'s cooldown block another', async () => {
    const { deps: d } = deps()
    await requestOtp(ctx.db, d, '09121234567', NOW)
    await expect(requestOtp(ctx.db, d, '09129876543', later(1))).resolves.toBeTruthy()
  })

  it('stops sending at the daily ceiling and starts again the next business day', async () => {
    const { notifier, deps: d } = deps({ otpDailyCeiling: 2, otpCooldownSeconds: 0 })
    await requestOtp(ctx.db, d, '09120000001', NOW)
    await requestOtp(ctx.db, d, '09120000002', NOW)
    // The ceiling throws from inside the transaction now (rolled back,
    // nothing written) — the RepoError and its message must come out as-is.
    await expect(requestOtp(ctx.db, d, '09120000003', NOW)).rejects.toThrow('در حال حاضر امکان ارسال کد وجود ندارد')
    expect(notifier.sent).toHaveLength(2)
    // 00:30 the next day, Tehran.
    const tomorrow = zonedTimeToUtc('2026-09-13', 30, TZ)
    await expect(requestOtp(ctx.db, d, '09120000003', tomorrow)).resolves.toBeTruthy()
  })

  it('removes the row when the send fails, so a retry is not blocked by the cooldown', async () => {
    const failing: Notifier = { send: async () => { throw new Error('provider down') } }
    const settings = { ...DEFAULT_SETTINGS }
    await expect(requestOtp(ctx.db, { notifier: failing, settings, tz: TZ }, '09121234567', NOW))
      .rejects.toThrow('ارسال پیامک انجام نشد')
    const { notifier, deps: d } = deps()
    await expect(requestOtp(ctx.db, d, '09121234567', later(1))).resolves.toBeTruthy()
    expect(notifier.sent).toHaveLength(1)
  })

  // CRITICAL 1 regression guard: two requestOtp calls for the same phone,
  // fired together, must not both get past the cooldown.
  //
  // This does NOT prove the fix is race-free under concurrent Postgres
  // backends at READ COMMITTED — it cannot. `createTestDb` boots one
  // single-connection PGlite instance, which serialises every command onto
  // one queue: the second call's statements always run after the first's
  // have committed, no matter what the implementation does. This test would
  // pass against a correct fix (advisory lock + WHERE NOT EXISTS) and it
  // would ALSO pass against a naive single-statement `INSERT ... WHERE NOT
  // EXISTS` with no lock at all — that shape is provably not atomic under
  // READ COMMITTED with real concurrent connections (no unique constraint on
  // (phone, purpose) for it to serialise on), but PGlite's one-connection
  // model can't reproduce two backends racing to find out. What this test
  // DOES guard: a regression back to the original two-round-trip
  // read-then-write (SELECT last row, decide in JS, INSERT separately),
  // which this single JS-side test call CAN and does still fail against.
  it('serialises two concurrent requests for the same phone: exactly one send, exactly one row', async () => {
    const { notifier, deps: d } = deps()
    const results = await Promise.allSettled([
      requestOtp(ctx.db, d, '09121234567', NOW),
      requestOtp(ctx.db, d, '09121234567', NOW),
    ])
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(notifier.sent).toHaveLength(1)
    const rows = await ctx.db.execute('select id from otp_challenges')
    const list = (rows as unknown as { rows: unknown[] }).rows
      ?? (rows as unknown as unknown[])
    expect(list).toHaveLength(1)
  })

  // IMPORTANT 4(b): a bare `catch {}` around the compensating delete used to
  // discard the provider's failure entirely — no diagnostics anywhere. The
  // cause must carry *something* (enough to distinguish failure types) but
  // never the raw message or the phone it was sent to.
  it('narrows the cause on a send failure to a bare name, never the provider message or the phone', async () => {
    const failing: Notifier = {
      send: async () => { throw new Error('provider down: +989121234567 unreachable') },
    }
    const settings = { ...DEFAULT_SETTINGS }
    let caught: unknown
    try {
      await requestOtp(ctx.db, { notifier: failing, settings, tz: TZ }, '09121234567', NOW)
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(RepoError)
    const err = caught as RepoError
    expect(err.message).toBe('ارسال پیامک انجام نشد؛ لطفاً دوباره تلاش کنید')
    expect(err.cause).toEqual({ name: 'Error' })
    const causeText = JSON.stringify(err.cause)
    expect(causeText).not.toContain('989121234567')
    expect(causeText).not.toContain('provider down')
  })

  // IMPORTANT 4(a): if the compensating delete itself throws, that must go
  // through sanitisePgError like every other write — never propagate a raw
  // driver error (which can carry bound params, e.g. a phone) to the caller.
  it('sanitises a failure in the compensating delete too, instead of letting it propagate raw', async () => {
    const failing: Notifier = { send: async () => { throw new Error('provider down') } }
    const settings = { ...DEFAULT_SETTINGS }
    const patched = ctx.db as unknown as { delete: unknown }
    const originalDelete = patched.delete
    const rawDriverError = Object.assign(
      new Error('raw driver blew up: phone=+989121234567'),
      { code: '55000' },
    )
    patched.delete = () => ({ where: async () => { throw rawDriverError } })
    try {
      let caught: unknown
      try {
        await requestOtp(ctx.db, { notifier: failing, settings, tz: TZ }, '09121234567', NOW)
      } catch (err) {
        caught = err
      }
      expect(caught).toBeInstanceOf(RepoError)
      const err = caught as RepoError
      expect(err.message).toBe('ارسال پیامک انجام نشد؛ لطفاً دوباره تلاش کنید')
      const text = JSON.stringify({ message: err.message, cause: err.cause })
      expect(text).not.toContain('989121234567')
      expect(text).not.toContain('raw driver blew up')
    } finally {
      patched.delete = originalDelete
    }
  })
})

// PRODUCTION-BLOCKING regression guard: through postgres-js, drizzle passes
// a bare `Date` parameter straight through and the driver throws
// `ERR_INVALID_ARG_TYPE`. PGlite (this suite's driver) serialises a `Date`
// fine, so nothing above catches this — only inspecting the rendered
// parameters does.
describe('challengeInsertSql', () => {
  it('binds every instant as ISO text, never a bare Date', () => {
    const chunk = challengeInsertSql({
      phone: '+989121234567',
      purpose: 'booking',
      codeHash: 'a'.repeat(64),
      salt: 'saltsaltsalt',
      expiresAt: NOW,
      now: NOW,
      cooldownThreshold: NOW,
    })
    const { params } = new PgDialect().sqlToQuery(chunk)
    expect(params.some((p) => p instanceof Date)).toBe(false)
  })
})

describe('peekChallenge and verifyOtpInTx', () => {
  async function challenge(over: Partial<typeof DEFAULT_SETTINGS> = {}) {
    const { notifier, deps: d } = deps(over)
    const r = await requestOtp(ctx.db, d, '09121234567', NOW)
    return { id: r.challengeId, code: notifier.sent[0].params.code }
  }

  it('peeks the phone of a live challenge and null once it is gone', async () => {
    const { id, code } = await challenge()
    expect(await peekChallenge(ctx.db, id, 5, NOW, 'booking')).toEqual({ phone: '+989121234567', deviceId: null })
    expect(await peekChallenge(ctx.db, id, 5, later(6 * 60), 'booking')).toBeNull()
    await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code, maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(await peekChallenge(ctx.db, id, 5, NOW, 'booking')).toBeNull()
  })

  it('verifies the right code once, and reports the phone it was sent to', async () => {
    const { id, code } = await challenge()
    const first = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code, maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(first).toEqual({ ok: true, phone: '+989121234567' })
    const second = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code, maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(second).toEqual({ ok: false, reason: 'expired' })
  })

  it('counts a wrong guess and kills the code after the attempt cap', async () => {
    const { id, code } = await challenge()
    const wrong = code === '000000' ? '000001' : '000000'
    for (let i = 0; i < 5; i++) {
      const r = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code: wrong, maxAttempts: 5, purpose: 'booking' }, NOW))
      expect(r).toEqual({ ok: false, reason: 'wrong' })
    }
    const r = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code, maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(r).toEqual({ ok: false, reason: 'expired' })
  })

  it('treats a code past its TTL as expired even when right', async () => {
    const { id, code } = await challenge()
    const r = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code, maxAttempts: 5, purpose: 'booking' }, later(5 * 60 + 1)))
    expect(r).toEqual({ ok: false, reason: 'expired' })
  })

  it('answers expired for an unknown id, not an error', async () => {
    const r = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: '00000000-0000-0000-0000-000000000000', code: '123456', maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(r).toEqual({ ok: false, reason: 'expired' })
  })

  // FOLDED-IN 7: the 5-wrong-then-right test above cannot tell "cap reached"
  // from "the first wrong guess already killed the row". One wrong guess
  // must leave the challenge usable.
  it('leaves the challenge usable after a single wrong guess', async () => {
    const { id, code } = await challenge()
    const wrong = code === '000000' ? '000001' : '000000'
    const first = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code: wrong, maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(first).toEqual({ ok: false, reason: 'wrong' })
    const second = await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code, maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(second).toEqual({ ok: true, phone: '+989121234567' })
  })

  // IMPORTANT 5 regression: a challenge that has burned every attempt can
  // never verify again, so it must not peek as live either — otherwise a
  // caller shows "enter the code we sent" for a code that can only ever
  // answer `expired`.
  it('does not peek a challenge that has burned every attempt as live', async () => {
    const { id, code } = await challenge()
    const wrong = code === '000000' ? '000001' : '000000'
    for (let i = 0; i < 5; i++) {
      await ctx.db.transaction((tx) => verifyOtpInTx(tx, { challengeId: id, code: wrong, maxAttempts: 5, purpose: 'booking' }, NOW))
    }
    expect(await peekChallenge(ctx.db, id, 5, NOW, 'booking')).toBeNull()
  })
})

describe('purposes, caps and reports (phase 4b)', () => {
  const issue = (
    phone: string,
    at: Date,
    opts: { purpose: OtpPurpose; deviceId?: string | null },
    over: Partial<typeof DEFAULT_SETTINGS> = {},
    report?: ReportFailure,
  ) => issueChallenge(ctx.db, { settings: { ...DEFAULT_SETTINGS, ...over }, tz: TZ, report }, phone, at, opts)

  it('never verifies a booking code as an admin login', async () => {
    const r = await issue('+989121234567', NOW, { purpose: 'booking' })
    if (!r.ok) throw new Error('expected a challenge')
    expect(await peekChallenge(ctx.db, r.challengeId, 5, NOW, 'admin_login')).toBeNull()
    const asAdmin = await ctx.db.transaction((tx) =>
      verifyOtpInTx(tx, { challengeId: r.challengeId, code: r.code, maxAttempts: 5, purpose: 'admin_login' }, NOW))
    expect(asAdmin).toEqual({ ok: false, reason: 'expired' })
    const asBooking = await ctx.db.transaction((tx) =>
      verifyOtpInTx(tx, { challengeId: r.challengeId, code: r.code, maxAttempts: 5, purpose: 'booking' }, NOW))
    expect(asBooking).toEqual({ ok: true, phone: '+989121234567' })
  })

  it('keeps each purpose under its own daily ceiling', async () => {
    const over = { otpDailyCeiling: 1 }
    expect((await issue('+989120000001', NOW, { purpose: 'booking' }, over)).ok).toBe(true)
    expect(await issue('+989120000002', NOW, { purpose: 'booking' }, over)).toEqual({ ok: false, refusal: 'daily_ceiling' })
    expect((await issue('+989120000002', NOW, { purpose: 'admin_login' }, over)).ok).toBe(true)
  })

  it('caps one number per business day, and leaves other numbers alone', async () => {
    const over = { otpCooldownSeconds: 0, otpPerPhoneDailyCap: 2 }
    const opts = { purpose: 'admin_login' as const }
    expect((await issue('+989120000001', NOW, opts, over)).ok).toBe(true)
    expect((await issue('+989120000001', later(1), opts, over)).ok).toBe(true)
    expect(await issue('+989120000001', later(2), opts, over)).toEqual({ ok: false, refusal: 'phone_daily_cap' })
    expect((await issue('+989120000002', later(3), opts, over)).ok).toBe(true)
    // 00:30 the next day, Tehran: a new count.
    expect((await issue('+989120000001', zonedTimeToUtc('2026-09-13', 30, TZ), opts, over)).ok).toBe(true)
  })

  // Iliya, 2026-10-03: a patient's number gets at most 30 booking codes a business day.
  it('sends a patient\'s number at most 30 booking codes a day, then the ceiling line', async () => {
    const { notifier, deps: d } = deps({ otpCooldownSeconds: 0 })
    for (let i = 0; i < 30; i++) await requestOtp(ctx.db, d, '09121234567', later(i))
    await expect(requestOtp(ctx.db, d, '09121234567', later(30))).rejects.toThrow('در حال حاضر امکان ارسال کد وجود ندارد')
    expect(notifier.sent).toHaveLength(30)
    expect(DEFAULT_SETTINGS.otpPerPhoneDailyCap).toBe(30)
  })

  it('answers a cooldown with the live challenge, so a double tap keeps the code already sent', async () => {
    const first = await issue('+989120000001', NOW, { purpose: 'admin_login' })
    if (!first.ok) throw new Error('expected a challenge')
    expect(await issue('+989120000001', later(10), { purpose: 'admin_login' }))
      .toEqual({ ok: false, refusal: 'cooldown', liveChallengeId: first.challengeId })
  })

  // Spec 4b §4.6, the lockout fix: a staff member's known browser has its own cooldown and cap,
  // and is not counted toward the site-wide ceiling, which is the strangers' budget.
  it('counts a known browser apart: its own cooldown and cap, outside the site-wide ceiling', async () => {
    const [u] = await ctx.db.insert(adminUsers).values({ phone: '+989120000001', name: 'منشی آزمایشی' }).returning()
    const [d] = await ctx.db
      .insert(adminDevices)
      .values({ adminUserId: u.id, tokenHash: 'd'.repeat(64), createdAt: NOW, lastUsedAt: NOW })
      .returning()
    const stranger = { purpose: 'admin_login' as const }
    const known = { purpose: 'admin_login' as const, deviceId: d.id }
    const tight = { otpPerPhoneDailyCap: 1, otpDailyCeiling: 1 }
    expect((await issue('+989120000001', NOW, stranger, tight)).ok).toBe(true)
    // Ten seconds on: inside the stranger's cooldown, past his cap of 1 and the ceiling of 1.
    const mine = await issue('+989120000001', later(10), known, tight)
    if (!mine.ok) throw new Error('expected a code for the known browser')
    // A cooldown of its own...
    expect(await issue('+989120000001', later(20), known, { ...tight, otpPerPhoneDailyCap: 2 }))
      .toEqual({ ok: false, refusal: 'cooldown', liveChallengeId: mine.challengeId })
    // ...a cap of its own...
    expect(await issue('+989120000001', later(90), known, tight)).toEqual({ ok: false, refusal: 'phone_daily_cap' })
    // ...and the strangers' ceiling still holds for them.
    expect(await issue('+989120000002', later(91), stranger, { otpDailyCeiling: 1 })).toEqual({ ok: false, refusal: 'daily_ceiling' })
    const rows = await ctx.db.select({ deviceId: otpChallenges.deviceId }).from(otpChallenges).orderBy(otpChallenges.createdAt)
    expect(rows.map((r) => r.deviceId)).toEqual([null, d.id])
  })

  it('reports a ceiling hit and a failed send under their purpose', async () => {
    const seen: [HandledFailure, string][] = []
    const report: ReportFailure = (failure, source) => { seen.push([failure, source]) }
    await issue('+989120000001', NOW, { purpose: 'admin_login' }, { otpDailyCeiling: 0 }, report)
    const failing: Notifier = { send: async () => { throw new Error('provider down') } }
    await expect(requestOtp(ctx.db, { notifier: failing, settings: { ...DEFAULT_SETTINGS }, tz: TZ, report }, '09121234567', NOW))
      .rejects.toThrow('ارسال پیامک انجام نشد')
    expect(seen).toEqual([['daily_ceiling', 'otp:admin_login'], ['sms_failed', 'otp:booking']])
  })

  describe('in production with no AUTH_SECRET', () => {
    afterEach(() => { vi.unstubAllEnvs() })

    it('writes nothing, sends nothing and reports once', async () => {
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('AUTH_SECRET', '')
      const seen: HandledFailure[] = []
      const { notifier, deps: d } = deps()
      await expect(requestOtp(ctx.db, { ...d, report: (failure) => { seen.push(failure) } }, '09121234567', NOW))
        .rejects.toThrow('ارسال کد انجام نشد')
      expect(notifier.sent).toHaveLength(0)
      expect(await ctx.db.select().from(otpChallenges)).toHaveLength(0)
      expect(seen).toEqual(['auth_secret_missing'])
    })
  })
})
