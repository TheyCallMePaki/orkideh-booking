import { and, count, desc, eq, gt, gte, isNull, lt, sql, type SQL } from 'drizzle-orm'
import { otpChallenges } from '../schema'
import type { Db } from '../types'
import type { BusinessSettings } from '../config'
import type { Notifier } from '../notify/types'
import { normalizePhone } from '../lib/phone'
import { utcToZonedMinutes, zonedTimeToUtc } from '../time/clock'
import { RepoError, sanitisePgError, type PgErrorRule } from '../repo/pg-error'
import { reportSafely, type ReportFailure } from '../repo/error-log'
import { authSecretAvailable } from '../auth/secret'
import { codeMatches, generateCode, hashCode, newSalt } from './code'

export type OtpSettings = Pick<
  BusinessSettings,
  'otpTtlMinutes' | 'otpMaxAttempts' | 'otpCooldownSeconds' | 'otpDailyCeiling' | 'otpPerPhoneDailyCap'
>

/**
 * What a code is for; the table's CHECK (migration 0014) allows exactly these. Each purpose has
 * its own cooldown, daily ceiling and locks, so a flood on one can never lock the other out, and
 * `verifyOtpInTx` accepts only a challenge of the purpose it was asked for: a booking code can
 * never log anyone into the panel.
 */
export type OtpPurpose = 'booking' | 'admin_login'

/** `report` receives the failures this module handles itself (repo/error-log.ts). */
export type OtpDeps = { notifier: Notifier; settings: OtpSettings; tz: string; report?: ReportFailure }

export type VerifyResult =
  | { ok: true; phone: string }
  | { ok: false; reason: 'wrong' | 'expired' }

/**
 * `issueChallenge`'s answer. Success carries the plain code because the SMS may go out later (the
 * admin login sends it after the reply, spec 4b §4.3); it goes only to `sendChallengeCode`, never
 * to a client.
 */
export type IssueResult =
  | { ok: true; challengeId: string; expiresAt: Date; code: string }
  | { ok: false; refusal: 'cooldown'; liveChallengeId: string | null }
  | { ok: false; refusal: 'daily_ceiling' | 'phone_daily_cap' | 'auth_secret_missing' }

type Refusal = Exclude<IssueResult, { ok: true }>['refusal']

const OTP_ERROR_RULES: PgErrorRule[] = []

/** The booking flow's line for each refusal, unchanged since phase 2. The admin login shows none of them. */
const REFUSAL_MESSAGE: Record<Refusal, string> = {
  cooldown: 'لطفاً چند لحظه صبر کنید و دوباره کد درخواست کنید',
  daily_ceiling: 'در حال حاضر امکان ارسال کد وجود ندارد؛ لطفاً با کلینیک تماس بگیرید',
  phone_daily_cap: 'در حال حاضر امکان ارسال کد وجود ندارد؛ لطفاً با کلینیک تماس بگیرید',
  auth_secret_missing: 'ارسال کد انجام نشد',
}

/**
 * The advisory-lock namespace for the daily ceiling. Constructed as
 * `otp-daily:<purpose>`, disjoint from the per-phone `<phone>:<purpose>`
 * and `book.ts`'s `<phone>:booking-write` because a normalised phone is
 * always `+<digits>` and never this literal.
 */
const DAILY_LOCK_NAMESPACE = 'otp-daily'

/** Midnight of the business-zone day `now` falls on. The daily ceiling counts from here. */
export function startOfBusinessDay(now: Date, tz: string): Date {
  return zonedTimeToUtc(utcToZonedMinutes(now, tz).dateISO, 0, tz)
}

/**
 * The one row a `db.execute(sql\`...\`)` call returns, across drivers: PGlite
 * hands back `{ rows }`, postgres-js hands back the row array itself.
 * Exported so tests reaching for a raw row (e.g. `book.test.ts`) share this
 * instead of retranscribing it.
 */
export function firstRow<T>(result: unknown): T | undefined {
  return (result as { rows?: T[] }).rows?.[0] ?? (result as T[])[0]
}

/**
 * postgres-js does not serialise a bare Date parameter; PGlite does. Bind
 * instants as ISO text and let the `::timestamptz` cast type them, so both
 * drivers agree.
 */
const isoParam = (d: Date) => d.toISOString()

/**
 * The cooldown-checked insert, factored out so a test can render it to
 * `{ sql, params }` (`PgDialect#sqlToQuery`) and assert none of its bound
 * parameters is a bare `Date` — see `challenge.test.ts`.
 */
export function challengeInsertSql(input: {
  phone: string
  purpose: string
  codeHash: string
  salt: string
  expiresAt: Date
  now: Date
  cooldownThreshold: Date
  /** The known browser that asked (admin login only, spec 4b §4.6); its cooldown is its own. */
  deviceId?: string | null
}): SQL {
  const { phone, purpose, codeHash, salt, expiresAt, now, cooldownThreshold } = input
  const deviceId = input.deviceId ?? null
  return sql`
    INSERT INTO otp_challenges (phone, purpose, device_id, code_hash, salt, expires_at, created_at)
    SELECT ${phone}, ${purpose}, ${deviceId}::uuid, ${codeHash}, ${salt}, ${isoParam(expiresAt)}::timestamptz, ${isoParam(now)}::timestamptz
    WHERE NOT EXISTS (
      SELECT 1 FROM otp_challenges
      WHERE phone = ${phone} AND purpose = ${purpose} AND device_id IS NOT DISTINCT FROM ${deviceId}::uuid
        AND created_at > ${isoParam(cooldownThreshold)}::timestamptz
    )
    RETURNING id
  `
}

/**
 * Writes one challenge, or says why not. Sends nothing: `sendChallengeCode` does, after this has
 * committed, so a concurrent caller's lock wait always resolves against a committed row.
 *
 * Refusals, all before anything is written: no usable `AUTH_SECRET` in production (reported),
 * the per-phone daily cap (`otpPerPhoneDailyCap`: 30 for a patient, 10 for staff), the purpose's
 * daily ceiling (reported),
 * and a second request inside the per-phone cooldown, which answers with that phone's live
 * challenge so a double tap does not strand the code already sent.
 *
 * The cooldown is the anti-abuse one, and an `INSERT ... SELECT ... WHERE NOT EXISTS` alone is
 * NOT enough to serialise it under READ COMMITTED (production's isolation level): that statement
 * takes its snapshot at command start, so two callers who both start before either commits both
 * see nothing recent and both insert. There is no unique constraint on `(phone, purpose)` for a
 * conflicting write to serialise on — the table legitimately holds many rows per phone over
 * time — so the lock is explicit: a per-`(phone, purpose)` advisory lock held for the
 * transaction (`pg_advisory_xact_lock`, released at commit or rollback). A second caller for the
 * same phone blocks on it until the first commits, and only then runs its own `WHERE NOT
 * EXISTS`, which now sees the committed row and refuses. The per-phone daily cap is counted
 * under the same lock.
 *
 * The daily ceiling is counted under a second lock, global to the purpose: counted outside it, a
 * burst of N distinct phones could all read 499 before any insert committed. Lock order is
 * per-phone → global for every caller, and confirmBooking's `<phone>:booking-write` lock is never
 * taken with these, so no two transactions can wait on each other. A refusal returns from inside
 * the transaction; nothing has been written by then, so its commit writes nothing.
 *
 * `deviceId` (spec 4b §4.6, the lockout fix) is a staff member's known browser. Its challenges
 * form a count of their own — cooldown, per-phone cap — apart from the one count every other
 * browser shares, so a stranger who knows her number cannot spend hers. It is also left out of
 * the daily ceiling, which is the strangers' budget: a known browser was unlocked by a real code,
 * and its own cap bounds it. Booking codes never carry one. The per-phone lock stays one key per
 * phone, so every count of a phone is still serialised.
 */
export async function issueChallenge(
  db: Db,
  deps: Pick<OtpDeps, 'settings' | 'tz' | 'report'>,
  phone: string,
  now: Date,
  opts: { purpose: OtpPurpose; deviceId?: string | null },
): Promise<IssueResult> {
  // A PgTransaction satisfies `Db`. Called with one, the transaction below would nest inside the
  // caller's with its locks already held, inverting the lock order. A programmer error.
  if (typeof (db as { rollback?: unknown }).rollback === 'function') {
    throw new Error('issueChallenge needs a root Db handle, not a transaction')
  }
  const source = `otp:${opts.purpose}`
  if (!authSecretAvailable()) {
    await reportSafely(deps.report, 'auth_secret_missing', source)
    return { ok: false, refusal: 'auth_secret_missing' }
  }
  const s = deps.settings
  const dayStart = startOfBusinessDay(now, deps.tz)
  const code = generateCode()
  const salt = newSalt()
  const codeHash = hashCode(code, salt)
  const expiresAt = new Date(now.getTime() + s.otpTtlMinutes * 60_000)
  const cooldownThreshold = new Date(now.getTime() - s.otpCooldownSeconds * 1000)
  const deviceId = opts.deviceId ?? null
  // The count this challenge belongs to: one known browser's, or the one every other browser shares.
  const sameBrowser = deviceId ? eq(otpChallenges.deviceId, deviceId) : isNull(otpChallenges.deviceId)

  let result!: IssueResult
  try {
    result = await db.transaction(async (tx): Promise<IssueResult> => {
      // `::text` casts on both sides of `||` keep the concatenation and the parameter types from
      // depending on inference.
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtextextended(${phone}::text || ':' || ${opts.purpose}::text, 0))
      `)
      const [mine] = await tx
        .select({ n: count() })
        .from(otpChallenges)
        .where(and(
          eq(otpChallenges.phone, phone),
          eq(otpChallenges.purpose, opts.purpose),
          sameBrowser,
          gte(otpChallenges.createdAt, dayStart),
        ))
      if (Number(mine?.n ?? 0) >= s.otpPerPhoneDailyCap) return { ok: false, refusal: 'phone_daily_cap' }

      if (deviceId === null) {
        await tx.execute(sql`
          SELECT pg_advisory_xact_lock(hashtextextended(${DAILY_LOCK_NAMESPACE}::text || ':' || ${opts.purpose}::text, 0))
        `)
        const [today] = await tx
          .select({ n: count() })
          .from(otpChallenges)
          .where(and(eq(otpChallenges.purpose, opts.purpose), isNull(otpChallenges.deviceId), gte(otpChallenges.createdAt, dayStart)))
        if (Number(today?.n ?? 0) >= s.otpDailyCeiling) return { ok: false, refusal: 'daily_ceiling' }
      }

      const inserted = firstRow<{ id: string }>(await tx.execute(
        challengeInsertSql({ phone, purpose: opts.purpose, codeHash, salt, expiresAt, now, cooldownThreshold, deviceId }),
      ))
      if (!inserted) {
        const [live] = await tx
          .select({ id: otpChallenges.id })
          .from(otpChallenges)
          .where(and(
            eq(otpChallenges.phone, phone),
            eq(otpChallenges.purpose, opts.purpose),
            sameBrowser,
            gt(otpChallenges.createdAt, cooldownThreshold),
            isNull(otpChallenges.consumedAt),
          ))
          .orderBy(desc(otpChallenges.createdAt))
          .limit(1)
        return { ok: false, refusal: 'cooldown', liveChallengeId: live?.id ?? null }
      }
      return { ok: true, challengeId: inserted.id, expiresAt, code }
    })
  } catch (err: unknown) {
    if (err instanceof RepoError) throw err
    sanitisePgError(err, OTP_ERROR_RULES, 'ارسال کد انجام نشد')
  }
  if (!result.ok && result.refusal === 'daily_ceiling') await reportSafely(deps.report, 'daily_ceiling', source)
  return result
}

/**
 * Sends a challenge's code, outside any transaction. If the provider throws, the failure is
 * reported as `sms_failed`, the row is deleted so the person is not locked out by the cooldown
 * of a code they never got, and a RepoError goes back. The cause is kept narrow on purpose: a
 * provider error can carry the phone in its message, and that must never reach a log.
 */
export async function sendChallengeCode(
  db: Db,
  deps: Pick<OtpDeps, 'notifier' | 'report'>,
  c: { challengeId: string; phone: string; code: string; purpose: OtpPurpose },
): Promise<void> {
  try {
    await deps.notifier.send({ to: c.phone, kind: 'otp', params: { code: c.code } })
  } catch (err: unknown) {
    const sendCause = { name: err instanceof Error ? err.name : typeof err }
    await reportSafely(deps.report, 'sms_failed', `otp:${c.purpose}`)
    // The compensating delete is a write too — it goes through sanitisePgError like every other
    // one. If it also fails, the send failure that got us here is folded into the cause.
    try {
      await db.delete(otpChallenges).where(eq(otpChallenges.id, c.challengeId))
    } catch (delErr: unknown) {
      try {
        sanitisePgError(delErr, OTP_ERROR_RULES, 'ارسال پیامک انجام نشد؛ لطفاً دوباره تلاش کنید')
      } catch (sanitised: unknown) {
        if (sanitised instanceof RepoError) {
          throw new RepoError(sanitised.message, { cause: { send: sendCause, delete: sanitised.cause } })
        }
        throw sanitised
      }
    }
    throw new RepoError('ارسال پیامک انجام نشد؛ لطفاً دوباره تلاش کنید', { cause: sendCause })
  }
}

/**
 * The booking flow's one call: normalise, issue, send. Every refusal is a RepoError carrying the
 * line the flow has always shown, and nothing is written before one.
 */
export async function requestOtp(
  db: Db,
  deps: OtpDeps,
  rawPhone: string,
  now: Date = new Date(),
): Promise<{ challengeId: string; expiresAt: Date }> {
  // Same guard as issueChallenge, kept here so the booking flow's message stays its own.
  if (typeof (db as { rollback?: unknown }).rollback === 'function') {
    throw new Error('requestOtp needs a root Db handle, not a transaction')
  }
  const phone = normalizePhone(rawPhone)
  if (!phone) throw new RepoError('شماره موبایل معتبر نیست')
  const r = await issueChallenge(db, deps, phone, now, { purpose: 'booking' })
  if (!r.ok) throw new RepoError(REFUSAL_MESSAGE[r.refusal])
  await sendChallengeCode(db, deps, { challengeId: r.challengeId, phone, code: r.code, purpose: 'booking' })
  return { challengeId: r.challengeId, expiresAt: r.expiresAt }
}

/**
 * The phone a live challenge was sent to. Reads only.
 *
 * "Live" must mean the same thing here as it does in `verifyOtpInTx` —
 * unconsumed, unexpired, AND still under its attempt cap. A challenge that
 * has burned every guess can never verify again, so it must not peek as
 * live either; otherwise a caller shows "we sent a code to +98…, enter it"
 * for a code that will only ever answer `expired`.
 *
 * Only a challenge of `purpose` counts; any other is answered as if it did not exist.
 */
export async function peekChallenge(
  db: Db,
  challengeId: string,
  maxAttempts: number,
  now: Date,
  purpose: OtpPurpose,
): Promise<{ phone: string; deviceId: string | null } | null> {
  const [row] = await db
    .select({ phone: otpChallenges.phone, deviceId: otpChallenges.deviceId })
    .from(otpChallenges)
    .where(and(
      eq(otpChallenges.purpose, purpose),
      eq(otpChallenges.id, challengeId),
      isNull(otpChallenges.consumedAt),
      gt(otpChallenges.expiresAt, now),
      lt(otpChallenges.attempts, maxAttempts),
    ))
    .limit(1)
  return row ?? null
}

/**
 * One guess. Runs inside the caller's transaction so `book.ts` can roll the
 * consumption back when the slot turns out to be taken.
 *
 * The attempt is counted by the same UPDATE that checks the row is still
 * live — `attempts < max`, unconsumed, unexpired — so there is no window
 * between "is it live?" and "count the guess". A wrong guess returns
 * normally (the caller commits, the count sticks); a right one sets
 * `consumed_at` with a second conditional write, and if that finds no row
 * someone else consumed it first.
 *
 * Only a challenge of `purpose` counts; any other is answered as if it did not exist.
 *
 * `challengeId` must already be a well-formed uuid — the action boundary
 * checks that; a malformed one here is a `22P02` from Postgres.
 */
export async function verifyOtpInTx(
  tx: Db,
  input: { challengeId: string; code: string; maxAttempts: number; purpose: OtpPurpose },
  now: Date,
): Promise<VerifyResult> {
  const [row] = await tx
    .update(otpChallenges)
    .set({ attempts: sql`${otpChallenges.attempts} + 1` })
    .where(and(
      eq(otpChallenges.id, input.challengeId),
      eq(otpChallenges.purpose, input.purpose),
      isNull(otpChallenges.consumedAt),
      gt(otpChallenges.expiresAt, now),
      lt(otpChallenges.attempts, input.maxAttempts),
    ))
    .returning({ phone: otpChallenges.phone, salt: otpChallenges.salt, codeHash: otpChallenges.codeHash })
  if (!row) return { ok: false, reason: 'expired' }
  if (!codeMatches(input.code, row.salt, row.codeHash)) return { ok: false, reason: 'wrong' }

  const [consumed] = await tx
    .update(otpChallenges)
    .set({ consumedAt: now })
    .where(and(eq(otpChallenges.id, input.challengeId), isNull(otpChallenges.consumedAt)))
    .returning({ id: otpChallenges.id })
  if (!consumed) return { ok: false, reason: 'expired' }
  return { ok: true, phone: row.phone }
}
