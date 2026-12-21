'use server'

import { revalidatePath } from 'next/cache'
import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { archiveStaff, createStaff, updateStaff } from '@/modules/booking/repo/staff'
import { asActionState, requireUuid, type ActionState } from '@/lib/admin-forms'
import { parseStaffForm } from './parse-staff'
import { saveStaffServicesAction } from './save-staff-services'

/**
 * Every action RETURNS its outcome — see `services/actions.ts` for why a
 * thrown message never reaches a production screen. `revalidatePath` runs
 * only once the write happened.
 */

/**
 * Create-or-update by a hidden `id` field, same pattern as
 * `services/actions.ts`'s `saveService`: the edit form posts the target's
 * id, the add form posts none. A blank title on the edit form has to CLEAR
 * the stored one, not leave it untouched — `updateStaff`'s `.set()` skips an
 * `undefined` field, so `title ?? null` is what makes that an explicit
 * write (same reasoning as services' `notFor`).
 */
export async function saveStaff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const { id, name, title } = parseStaffForm(fd)
    const db = getDb()
    if (id) {
      await updateStaff(db, id, { name, title: title ?? null })
    } else {
      await createStaff(db, { name, title })
    }
  })
  if (result.ok) revalidatePath('/admin/staff')
  return result
}

export async function archiveStaffAction(rawId: string): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const id = requireUuid(rawId, 'پرسنل پیدا نشد')
    await archiveStaff(getDb(), id)
  })
  if (result.ok) revalidatePath('/admin/staff')
  return result
}

export async function saveStaffServices(
  rawStaffId: string,
  rawServiceIds: string[],
): Promise<ActionState> {
  await requireAdmin()
  const result = await saveStaffServicesAction(getDb(), rawStaffId, rawServiceIds)
  if (result.ok) revalidatePath('/admin/staff')
  return result
}
