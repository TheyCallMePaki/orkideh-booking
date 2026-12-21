import { bounded, requireUuid } from '@/lib/admin-forms'
import { STAFF_NAME_MAX, STAFF_TITLE_MAX } from '../limits'

/**
 * Pure, exported, and tested on its own — a server action cannot be called from
 * vitest, but the validation is the part worth testing, so it lives out here (same
 * reasoning as `services/parse-service.ts`).
 *
 * Every refusal is a `FormError` (via `bounded`/`requireUuid`), which is what lets
 * the action return the message instead of throwing it.
 *
 * `title` is optional: a blank title is not an error, it's "no title" — so it can't
 * route through `bounded` (which throws on empty) unconditionally.
 *
 * `id` is optional too: present (a hidden field) on the edit form only, same as
 * `services/parse-service.ts` reads `id` from `actions.ts` rather than here. Checked
 * before a repo call for the same reason every other id crossing the boundary is —
 * a malformed one must answer exactly like a missing one, not reach Postgres raw.
 */
export function parseStaffForm(fd: FormData): { id?: string; name: string; title?: string } {
  const rawId = String(fd.get('id') ?? '').trim()
  const id = rawId ? requireUuid(rawId, 'پرسنل پیدا نشد') : undefined
  const name = bounded(fd, 'name', STAFF_NAME_MAX)
  const titleRaw = String(fd.get('title') ?? '').trim()
  const title = titleRaw ? bounded(fd, 'title', STAFF_TITLE_MAX) : undefined
  return { id, name, title }
}
