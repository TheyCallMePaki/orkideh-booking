import { getDb } from '@/db'
import { recordError, type ReportFailure } from '@/modules/booking/repo/error-log'

/**
 * The app's writers into «خطاها» (spec 4b §6). None of them ever throws, and none ever stores an
 * error's message: a driver error carries every bound parameter, and a کد ملی and a phone leaked
 * that way once. A failure to write falls back to console.error with the error's name only.
 */
async function safeRecord(e: { source: string; kind: string; digest?: string | null }): Promise<void> {
  try {
    await recordError(getDb(), e, new Date())
  } catch (err: unknown) {
    console.error('[error-log] not recorded', { name: err instanceof Error ? err.name : typeof err })
  }
}

const errorName = (err: unknown) => (err instanceof Error ? err.name : typeof err)

/** What the module's OTP and login code report (`sms_failed`, `daily_ceiling`, `login_locked`, `auth_secret_missing`). */
export const reportFailure: ReportFailure = (failure, source) => safeRecord({ source, kind: failure })

/** Next's own control flow (notFound, redirect) arrives as thrown errors; it is not a crash. */
const CONTROL_FLOW = /^NEXT_(HTTP_ERROR_FALLBACK|REDIRECT|NOT_FOUND)/

/**
 * `onRequestError`'s writer: the route pattern (`context.routePath`, never the requested path,
 * which can carry a query), the route type with the error's name, and the digest.
 */
export async function recordRequestError(err: unknown, context: { routePath: string; routeType: string }): Promise<void> {
  const digest = typeof err === 'object' && err !== null && 'digest' in err ? String((err as { digest: unknown }).digest) : null
  if (digest && CONTROL_FLOW.test(digest)) return
  await safeRecord({ source: context.routePath, kind: `${context.routeType}:${errorName(err)}`, digest })
}

/**
 * For the catch-alls (`asResult`, `asActionState`): an error they turned into the generic line
 * never reaches onRequestError, so it is written here. Fire and forget; with no database
 * configured (the unit tests) there is nowhere to write.
 */
export function recordUnexpected(source: string, err: unknown): void {
  if (!process.env.DATABASE_URL) return
  void safeRecord({ source, kind: `action:${errorName(err)}` })
}
