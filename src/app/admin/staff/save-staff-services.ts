import type { Db } from '@/modules/booking/types'
import { setStaffServices } from '@/modules/booking/repo/staff'
import { asActionState, requireUuid, FormError, type ActionState } from '@/lib/admin-forms'
import { STAFF_SERVICE_IDS_MAX } from '../limits'

/**
 * No `'use server'` here — same reasoning as `services/create-advisory.ts`:
 * this is the testable core, and `staff/actions.ts` is the thin
 * `'use server'` wrapper around it that adds `getDb()` and `revalidatePath`.
 *
 * Every id crossing the boundary is shape-checked before a repo call — a
 * malformed one would otherwise reach Postgres as a 22P02. The count cap
 * exists because the form posts the whole ticked set as a plain array with
 * no other server-side bound on its length.
 */
export async function saveStaffServicesAction(
  db: Db,
  rawStaffId: string,
  rawServiceIds: string[],
): Promise<ActionState> {
  return asActionState(async () => {
    const staffId = requireUuid(rawStaffId, 'پرسنل پیدا نشد')
    if (rawServiceIds.length > STAFF_SERVICE_IDS_MAX) {
      throw new FormError('تعداد سرویس‌های انتخاب‌شده بیش از حد مجاز است')
    }
    const serviceIds = rawServiceIds.map((id) => requireUuid(id, 'خدمت پیدا نشد'))
    await setStaffServices(db, staffId, serviceIds)
  })
}
