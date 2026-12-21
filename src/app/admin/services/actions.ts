'use server'

import { revalidatePath } from 'next/cache'
import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import {
  archiveService, createService, unarchiveService, updateService,
} from '@/modules/booking/repo/services'
import { deactivateAdvisory } from '@/modules/booking/repo/advisories'
import { asActionState, requireUuid, type ActionState } from '@/lib/admin-forms'
import { parseServiceForm } from './parse-service'
import { addAdvisoryAction } from './create-advisory'

/**
 * Every action here RETURNS its outcome. A thrown error reaches the client
 * as a digest only in a production build — React redacts the message — so
 * «نام سرویس الزامیه» would render as "Minified React error #441". The
 * parsers and repos still throw (a `FormError` / `RepoError`); `asActionState`
 * is where that becomes `{ error }`, and `revalidatePath` runs only when the
 * write actually happened.
 */

export async function saveService(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const input = parseServiceForm(fd)
    const rawId = String(fd.get('id') ?? '').trim()
    const db = getDb()
    if (rawId) {
      // Same message the repo throws for a missing row — a malformed id and a
      // deleted-out-from-under-you id are indistinguishable to the منشی, and
      // neither should reach Postgres as a raw 22P02 driver error.
      const id = requireUuid(rawId, 'خدمت پیدا نشد')
      await updateService(db, id, input)
    } else {
      await createService(db, input)
    }
  })
  if (result.ok) revalidatePath('/admin/services')
  return result
}

export async function archiveServiceAction(rawId: string): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const id = requireUuid(rawId, 'خدمت پیدا نشد')
    await archiveService(getDb(), id)
  })
  if (result.ok) revalidatePath('/admin/services')
  return result
}

export async function unarchiveServiceAction(rawId: string): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const id = requireUuid(rawId, 'خدمت پیدا نشد')
    await unarchiveService(getDb(), id)
  })
  if (result.ok) revalidatePath('/admin/services')
  return result
}

export async function addAdvisory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin()
  const result = await addAdvisoryAction(getDb(), fd)
  if (result.ok) revalidatePath('/admin/services')
  return result
}

export async function removeAdvisory(rawId: string): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const id = requireUuid(rawId, 'یادآوری پیدا نشد')
    await deactivateAdvisory(getDb(), id)
  })
  if (result.ok) revalidatePath('/admin/services')
  return result
}
