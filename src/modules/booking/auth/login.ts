import { randomUUID } from 'node:crypto'
import { and, count, desc, eq, gt, isNull, sql, type SQL } from 'drizzle-orm'
import { auditLog } from '../schema'
import type { Db } from '../types'
import type { Notifier } from '../notify/types'
import { normalizePhone } from '../lib/phone'
import { RepoError } from '../repo/pg-error'
import { reportSafely, type ReportFailure } from '../repo/error-log'
import { issueChallenge, peekChallenge, sendChallengeCode, verifyOtpInTx } from '../otp/challenge'
import { authSecretAvailable } from './secret'
import { ADMIN_LIMITS, ADMIN_OTP_SETTINGS } from './limits'
import { activeAdminByPhone } from './admin-users'
import { audit } from './audit'
import { logCodeRequest } from './code-log'
import { createDevice, knownDevice, touchDevice } from './devices'
import { createSession, endSession } from './sessions'

export type LoginDeps = { notifier: Notifier; tz: string; report?: ReportFailure }

/**
 * Who is asking, as the app read it off the request: the device cookie's tokens (spec 4b §4.2)
 * and the address from the one header the deploy trusts, or null (§3.3). Neither opens anything:
 * the tokens only pick the browser count (§4.6), and the IP is only written down.
 */
export type LoginClient = { deviceTokens: string[]; ip: string | null }

/**
 * What a code request answers. `send` is non-null only when a code was really issued; the caller
 * runs it after the reply has gone out (Next's `after()`), so the SMS provider's latency cannot
 * be timed either. The shape is the same for every outcome.
 */
export type CodeRequest = { challengeId: string; send: (() => Promise<void>) | null }

/**
 * A login's answer. On success `deviceToken` is a new known-browser token for the device cookie
 * when the code was asked from a browser new to this staff member, and null when it came from a
 * known one (the cookie keeps its tokens).
 */
export type LoginResult = { ok: true; token: string; expiresAt: Date; deviceToken: string | null } | { ok: false }

const PURPOSE = 'admin_login'
const SOURCE = 'admin_login'

/** A fresh random uuid, never stored: what an unknown, locked or capped number is answered with. */
const decoy = (): CodeRequest => ({ challengeId: randomUUID(), send: null })

/** One browser count's audit rows: a known browser's, or the one every other browser shares. */
const inCount = (deviceId: string | null): SQL => (deviceId ? eq(auditLog.deviceId, deviceId) : isNull(auditLog.deviceId))

/**
 * Locked while a `login_locked` row for this user, in this browser count, is younger than the
 * lock (spec 4b §4.6). A stranger's lock never reaches a browser she has logged in on.
 */
export async function isLocked(db: Db, adminUserId: string, deviceId: string | null, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - ADMIN_LIMITS.lockMinutes * 60_000)
  const [row] = await db
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(and(eq(auditLog.actorAdminId, adminUserId), eq(auditLog.action, 'login_locked'), inCount(deviceId), gt(auditLog.at, since)))
    .orderBy(desc(auditLog.at))
    .limit(1)
  return row !== undefined
}

/** Wrong guesses in one browser count inside the window, counted only after its last lock, so a lifted lock starts clean. */
async function recentFailures(db: Db, adminUserId: string, deviceId: string | null, now: Date): Promise<number> {
  const windowStart = new Date(now.getTime() - ADMIN_LIMITS.lockoutWindowMinutes * 60_000)
  const [lastLock] = await db
    .select({ at: auditLog.at })
    .from(auditLog)
    .where(and(eq(auditLog.actorAdminId, adminUserId), eq(auditLog.action, 'login_locked'), inCount(deviceId)))
    .orderBy(desc(auditLog.at))
    .limit(1)
  const from = lastLock && lastLock.at > windowStart ? lastLock.at : windowStart
  const [row] = await db
    .select({ n: count() })
    .from(auditLog)
    .where(and(eq(auditLog.actorAdminId, adminUserId), eq(auditLog.action, 'login_failed'), inCount(deviceId), gt(auditLog.at, from)))
  return Number(row?.n ?? 0)
}

/**
 * The code-request log never changes the reply (spec 4b §4.3): a failure to write it is told to
 * the console by the error's name only, never its message, which can carry the bound number.
 */
async function logSafely(db: Db, e: Parameters<typeof logCodeRequest>[1], now: Date, tz: string): Promise<void> {
  try {
    await logCodeRequest(db, e, now, tz)
  } catch (err: unknown) {
    console.error('admin code log failed:', err instanceof Error ? err.name : typeof err)
  }
}

/**
 * Spec 4b §4.3. A malformed number is the only refusal that depends on input, and it depends only
 * on the format; nothing is written before it. A request that is not from one of the staff
 * member's known browsers — every stranger's, and hers from a new browser — goes into the
 * code-request log first, whatever happens next. Every other outcome — not on the list, locked,
 * the number's daily cap, the site-wide ceiling, no secret — answers like a real one with nothing
 * sent; a cooldown on one of her known browsers answers with that browser's live challenge, so a
 * double tap there does not strand the code already sent, and on any other browser it is a decoy
 * like the rest. The caller adds the reply floor (`atLeast`).
 */
export async function requestAdminCode(
  db: Db,
  deps: LoginDeps,
  rawPhone: string,
  client: LoginClient,
  now: Date = new Date(),
): Promise<CodeRequest> {
  const phone = normalizePhone(rawPhone)
  if (!phone) throw new RepoError('شماره موبایل معتبر نیست')
  const user = await activeAdminByPhone(db, phone)
  const deviceId = user ? await knownDevice(db, client.deviceTokens, user.id, now) : null
  if (!deviceId) await logSafely(db, { phone, ip: client.ip, adminUserId: user?.id ?? null }, now, deps.tz)
  if (!user || (await isLocked(db, user.id, deviceId, now))) return decoy()
  const r = await issueChallenge(
    db,
    { settings: ADMIN_OTP_SETTINGS, tz: deps.tz, report: deps.report },
    phone,
    now,
    { purpose: PURPOSE, deviceId },
  )
  if (!r.ok) {
    // The live id goes back only to a known browser: from any other, a staff number answering
    // twice with one id and an unknown number with two would tell a stranger which is which.
    return r.refusal === 'cooldown' && r.liveChallengeId && deviceId ? { challengeId: r.liveChallengeId, send: null } : decoy()
  }
  await audit(db, { action: 'login_code_requested', at: now, actorAdminId: user.id, ip: client.ip, deviceId })
  const { challengeId, code } = r
  return {
    challengeId,
    send: () => sendChallengeCode(db, { notifier: deps.notifier, report: deps.report }, { challengeId, phone, code, purpose: PURPOSE }),
  }
}

/**
 * Spec 4b §4.4. `challengeId` must be a well-formed uuid and `code` six digits (the action
 * boundary checks; a malformed one never reaches here). One transaction: the live `admin_login`
 * challenge's phone and browser count, its per-number lock (the same `<phone>:admin_login` key
 * `issueChallenge` takes first), the user still on the list, then — only when that count is not
 * locked — the guess. A locked count's guesses are not evaluated at all, so a guess during a lock
 * can neither burn nor probe a code (plan 4b, decided while planning #3). The count is the
 * challenge's, fixed when the code was asked for: the challenge id went back only to that browser.
 * A wrong guess commits its attempt and records `login_failed`; the fifth inside 15 minutes in the
 * same count records `login_locked`. Success from a browser new to her mints a known-browser token;
 * from a known one it keeps that browser known another 180 days. Every failure is `{ ok: false }`.
 */
export async function verifyAdminCode(
  db: Db,
  deps: Pick<LoginDeps, 'report'>,
  input: { challengeId: string; code: string },
  client: Pick<LoginClient, 'ip'>,
  now: Date = new Date(),
): Promise<LoginResult> {
  if (!authSecretAvailable()) {
    await reportSafely(deps.report, 'auth_secret_missing', SOURCE)
    return { ok: false }
  }
  let lockedNow = false
  const out = await db.transaction(async (tx): Promise<LoginResult> => {
    const live = await peekChallenge(tx, input.challengeId, ADMIN_LIMITS.guessesPerCode, now, PURPOSE)
    if (!live) return { ok: false }
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(hashtextextended(${live.phone}::text || ':' || ${PURPOSE}::text, 0))
    `)
    const user = await activeAdminByPhone(tx, live.phone)
    const deviceId = live.deviceId
    if (!user || (await isLocked(tx, user.id, deviceId, now))) return { ok: false }

    const v = await verifyOtpInTx(
      tx,
      { challengeId: input.challengeId, code: input.code, maxAttempts: ADMIN_LIMITS.guessesPerCode, purpose: PURPOSE },
      now,
    )
    const seen = { actorAdminId: user.id, ip: client.ip, deviceId }
    if (v.ok) {
      const session = await createSession(tx, user.id, now)
      let deviceToken: string | null = null
      if (deviceId) await touchDevice(tx, deviceId, now)
      else deviceToken = (await createDevice(tx, user.id, now)).token
      await audit(tx, { action: 'login_succeeded', at: now, ...seen })
      return { ok: true, ...session, deviceToken }
    }
    if (v.reason === 'wrong') {
      await audit(tx, { action: 'login_failed', at: now, ...seen })
      if ((await recentFailures(tx, user.id, deviceId, now)) >= ADMIN_LIMITS.lockoutFailures) {
        await audit(tx, { action: 'login_locked', at: now, ...seen })
        lockedNow = true
      }
    }
    return { ok: false }
  })
  if (lockedNow) await reportSafely(deps.report, 'login_locked', SOURCE)
  return out
}

/** «خروج» (spec 4b §4.5): ends this session and records it, once. The device cookie is not touched. */
export async function logout(db: Db, admin: { sessionId: string; adminUserId: string }, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    if (await endSession(tx, admin.sessionId, now)) {
      await audit(tx, { action: 'logout', at: now, actorAdminId: admin.adminUserId })
    }
  })
}
