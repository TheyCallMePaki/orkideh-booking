import type { Db } from '@/modules/booking/types'
import type { Notifier } from '@/modules/booking/notify'
import type { ReportFailure } from '@/modules/booking/repo/error-log'
import { getBusiness } from '@/modules/booking/repo/business'
import { requestAdminCode, verifyAdminCode, type LoginClient } from '@/modules/booking/auth/login'
import { atLeast } from '@/modules/booking/auth/floor'
import { ADMIN_LIMITS } from '@/modules/booking/auth/limits'
import { toLatinDigits } from '@/modules/booking/lib/digits'
import { FormError, UUID } from '@/lib/admin-forms'
import { parsePhoneInput } from '@/app/(site)/nobat/parse'
import { VERIFY_FAILED } from './copy'

export type LoginOptions = { now?: Date; floorMs?: number; report?: ReportFailure }

/**
 * «ارسال کد» (spec 4b §4.3). Every outcome answers `{ challengeId }` and nothing else, after the
 * floor; the SMS, when there is one, goes to `schedule` (Next's `after()`), so neither the
 * database work nor the provider can be timed. Only a malformed number is refused, with the
 * booking flow's own line.
 */
export async function requestCodeWith(
  db: Db,
  notifier: Notifier,
  input: { phone: unknown },
  client: LoginClient,
  schedule: (task: () => Promise<void>) => void,
  opts: LoginOptions = {},
): Promise<{ challengeId: string }> {
  return atLeast(opts.floorMs ?? ADMIN_LIMITS.replyFloorMs, async () => {
    const phone = parsePhoneInput(input.phone)
    const { timezone } = await getBusiness(db)
    const r = await requestAdminCode(db, { notifier, tz: timezone, report: opts.report }, phone, client, opts.now ?? new Date())
    const send = r.send
    if (send) {
      schedule(async () => {
        try {
          await send()
        } catch {
          // sendChallengeCode already reported `sms_failed` and removed the row.
        }
      })
    }
    return { challengeId: r.challengeId }
  })
}

/**
 * «ورود» (spec 4b §4.4). Any failure is the one line, after the floor; a malformed id or code
 * never reaches the database. On success the session token and the new browser token, if any, go
 * to `setCookies` with the browser's current tokens, and nowhere else.
 */
export async function verifyCodeWith(
  db: Db,
  input: { challengeId: unknown; code: unknown },
  client: LoginClient,
  setCookies: (login: { token: string; deviceToken: string | null }, deviceTokens: string[]) => Promise<void>,
  opts: LoginOptions = {},
): Promise<void> {
  return atLeast(opts.floorMs ?? ADMIN_LIMITS.replyFloorMs, async () => {
    const challengeId = typeof input.challengeId === 'string' ? input.challengeId.trim() : ''
    const code = toLatinDigits(typeof input.code === 'string' ? input.code : '').replace(/\s/g, '')
    if (!UUID.test(challengeId) || !/^[0-9]{6}$/.test(code)) throw new FormError(VERIFY_FAILED)
    const r = await verifyAdminCode(db, { report: opts.report }, { challengeId, code }, client, opts.now ?? new Date())
    if (!r.ok) throw new FormError(VERIFY_FAILED)
    await setCookies({ token: r.token, deviceToken: r.deviceToken }, client.deviceTokens)
  })
}
