'use server'

import { revalidatePath } from 'next/cache'
import { getDb } from '@/db'
import { requireAdmin } from '@/lib/admin-session'
import { asActionState, requireUuid, type ActionState } from '@/lib/admin-forms'
import { addTimeOff, removeTimeOff, setWeeklyHours } from '@/modules/booking/repo/hours'
import { getBusiness } from '@/modules/booking/repo/business'
import { parseWeekForm } from './parse-week'
import { parseTimeOffForm } from './parse-time-off'

/**
 * `'use server'` files may only export async functions — that is why the
 * parser and `WEEK_ORDER` / `WEEKDAY_LABELS` live in `parse-week.ts` instead
 * (a plain module, importable from a test and from the client `WeekEditor`).
 *
 * Every action RETURNS its outcome — see `services/actions.ts` for why a
 * thrown message never reaches a production screen. `revalidatePath` runs
 * only once the write happened.
 */

export async function saveWeek(fd: FormData): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    // Same reasoning as services/actions.ts: a malformed id and a deleted-out-
    // from-under-you id look the same to the منشی, and neither should reach
    // Postgres as a raw driver error.
    const staffId = requireUuid(fd.get('staffId'), 'پرسنل پیدا نشد')
    const rows = parseWeekForm(fd)
    await setWeeklyHours(getDb(), staffId, rows)
  })
  if (result.ok) revalidatePath('/admin/hours')
  return result
}

export async function saveTimeOff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const db = getDb()
    const business = await getBusiness(db)
    const input = parseTimeOffForm(fd, business.timezone)
    await addTimeOff(db, input)
  })
  if (result.ok) revalidatePath('/admin/hours')
  return result
}

export async function deleteTimeOff(rawId: string): Promise<ActionState> {
  await requireAdmin()
  const result = await asActionState(async () => {
    const id = requireUuid(rawId, 'مرخصی پیدا نشد')
    await removeTimeOff(getDb(), id)
  })
  if (result.ok) revalidatePath('/admin/hours')
  return result
}
