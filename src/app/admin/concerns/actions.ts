'use server'

import { revalidatePath } from 'next/cache'
import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { asActionState, requireUuid, type ActionState } from '@/lib/admin-forms'
import { deactivateConcern } from '@/modules/booking/repo/concerns'
import { addConcernAction } from './create-concern'

/**
 * Every action RETURNS its outcome — see `services/actions.ts` for why a
 * thrown message never reaches a production screen. `revalidatePath` runs
 * only once the write happened.
 */

export async function addConcern(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin()
  const result = await addConcernAction(getDb(), fd)
  if (result.ok) revalidatePath('/admin/concerns')
  return result
}

export async function removeConcern(rawId: string): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    // Same message the repo throws for a missing row — a malformed id and a
    // deleted-out-from-under-you id are indistinguishable to the منشی, and
    // neither should reach Postgres as a raw 22P02 driver error.
    const id = requireUuid(rawId, 'لینک پیدا نشد')
    await deactivateConcern(getDb(), id)
  })
  if (result.ok) revalidatePath('/admin/concerns')
  return result
}
