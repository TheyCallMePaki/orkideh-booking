import type { Db } from '@/modules/booking/types'
import { listServices } from '@/modules/booking/repo/services'
import { FormError, requireUuid } from '@/lib/admin-forms'

/**
 * Shared by every admin form that points a new row at a service (concerns,
 * advisories, …) rather than each writing its own uuid check + existence
 * lookup + Persian message.
 *
 * The uuid shape is checked before touching the database: Postgres raises
 * `22P02` on a malformed uuid, an unhandled 500, and a malformed id has to
 * answer exactly like a missing one anyway — same message, same code path.
 *
 * `listServices` hides archived services (see services.ts), so an archived
 * service's own id is indistinguishable here from one that never existed —
 * intentional: a concern or advisory should not attach to a service that no
 * longer appears anywhere in the admin.
 */
export async function requireServiceId(db: Db, raw: string): Promise<string> {
  const id = requireUuid(raw, 'خدمت پیدا نشد')
  const exists = (await listServices(db)).some((s) => s.id === id)
  if (!exists) throw new FormError('خدمت پیدا نشد')
  return id
}
