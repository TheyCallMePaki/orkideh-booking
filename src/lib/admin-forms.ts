import { RepoError, pgErrorInfo } from '@/modules/booking/repo/pg-error'
import { UNEXPECTED_MESSAGE } from './messages'
import { recordUnexpected } from './error-log'

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A refusal written for the منشی to read: a Persian message with nothing
 * interpolated into it. Thrown by the parsers, `bounded`, `requireUuid` and
 * `requireServiceId`; the repo layer's equivalent is `RepoError`.
 *
 * Why the class matters: in a production build React forwards a thrown
 * server-action error to the client as a digest only — the message is
 * redacted, and the screen shows "Minified React error #441" instead of
 * «نام سرویس الزامیه». So a form action never throws to the UI; it RETURNS
 * `{ error }` (see `asActionState`), and `expectedMessage` decides which
 * messages are safe to return: ours, marked by this class, and nothing else.
 * `next dev` forwards every message, which is how this went unnoticed.
 *
 * Despite the file name this serves the public booking actions too
 * (`src/lib/public-actions.ts`); it lives in the neutral `src/lib/` and
 * never imports anything under `src/app/admin/`.
 */
export class FormError extends Error {
  override name = 'FormError'
}

/** What every form-facing admin action resolves to; `AdminForm` renders it. */
export type ActionState = { ok?: boolean; error?: string }

/** The one line shown for anything that was not a deliberate refusal (src/lib/messages.ts). */
export { UNEXPECTED_MESSAGE }

const EXPECTED_NAMES = new Set(['FormError', 'RepoError'])

/**
 * The message to show for a caught error: the error's own text when we wrote
 * it (a `FormError` or `RepoError`), a fixed line otherwise. A driver error's
 * `.message` carries the query text and every bound parameter — a phone
 * number, a کد ملی — and must never reach a screen, so the default is to say
 * nothing specific. The name check backs the `instanceof` so a second copy of
 * a module (vitest, a hot reload) cannot turn a refusal into a generic line.
 */
export function expectedMessage(e: unknown): string {
  if (e instanceof FormError || e instanceof RepoError) return e.message
  if (e instanceof Error && EXPECTED_NAMES.has(e.name) && e.message) return e.message
  return UNEXPECTED_MESSAGE
}

/**
 * Runs a form handler and turns its outcome into an `ActionState`: `{ ok }`
 * when it resolves, `{ error }` with a safe message when it throws. The
 * caller does `revalidatePath` on the `ok` branch only — a refused write has
 * changed nothing worth re-rendering.
 *
 * An unexpected error is logged server-side by name and SQLSTATE only; its
 * message is left out for the same reason it is not returned.
 */
export async function asActionState(run: () => Promise<void>): Promise<ActionState> {
  try {
    await run()
    return { ok: true }
  } catch (e) {
    const message = expectedMessage(e)
    if (message === UNEXPECTED_MESSAGE) {
      const { code, constraint } = pgErrorInfo(e)
      const name = e instanceof Error ? e.name : typeof e
      console.error('[admin] unexpected error in a form action', { name, code, constraint })
      recordUnexpected('actions/panel', e)
    }
    return { error: message }
  }
}

/**
 * Type-checking is half a boundary; length is the other half. Every text field
 * gets a bound here rather than letting Postgres raise on an oversized value —
 * a database error is a 500, a refusal is a message.
 */
export function bounded(fd: FormData, key: string, max: number): string {
  const v = String(fd.get(key) ?? '').trim()
  if (v === '') throw new FormError('این فیلد نمی‌تواند خالی باشد')
  if (v.length > max) throw new FormError('متن طولانی‌تر از حد مجاز است')
  return v
}

/**
 * The shape check every id from a form or a query goes through before a repo
 * call. Postgres raises `22P02` on a malformed uuid — an unhandled 500 — and a
 * malformed id has to answer exactly like a missing one anyway, so the caller
 * passes the same not-found message the repo would use.
 */
export function requireUuid(raw: unknown, message: string): string {
  const v = String(raw ?? '').trim()
  if (!UUID.test(v)) throw new FormError(message)
  return v
}
