'use server'

import { revalidatePath } from 'next/cache'
import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { updateBusinessInfo } from '@/modules/booking/repo/business'
import { asActionState, type ActionState } from '@/lib/admin-forms'
import { parseClinicForm } from './parse-clinic'

/** Returns its outcome, like every admin action — a thrown message is redacted in production. */
export async function saveClinicInfo(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    await updateBusinessInfo(getDb(), parseClinicForm(fd))
  })
  if (result.ok) revalidatePath('/admin/clinic')
  return result
}
