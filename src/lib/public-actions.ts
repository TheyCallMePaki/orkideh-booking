import { expectedMessage } from './admin-forms'
import { UNEXPECTED_MESSAGE } from './messages'
import { recordUnexpected } from './error-log'
import { pgErrorInfo } from '@/modules/booking/repo/pg-error'

/** What every public action resolves to. The flow renders `error` under the control that caused it. */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

/**
 * `asActionState` for actions that return data. Same contract: a
 * `FormError`/`RepoError` message travels back as `error`; anything else
 * becomes the one generic line and is logged by name and SQLSTATE only —
 * never by message, which for a driver error carries the bound parameters —
 * and written to «خطاها» under `source` (spec 4b §6).
 */
export async function asResult<T>(run: () => Promise<T>, source = 'actions/site'): Promise<Result<T>> {
  try {
    return { ok: true, data: await run() }
  } catch (e) {
    const message = expectedMessage(e)
    if (message === UNEXPECTED_MESSAGE) {
      const { code, constraint } = pgErrorInfo(e)
      console.error('[nobat] unexpected error in an action', {
        name: e instanceof Error ? e.name : typeof e, code, constraint,
      })
      recordUnexpected(source, e)
    }
    return { ok: false, error: message }
  }
}
