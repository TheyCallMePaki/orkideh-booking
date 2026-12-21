import { and, eq, isNull, asc } from 'drizzle-orm'
import { staff, staffServices } from '../schema'
import type { Db } from '../types'
import { sanitisePgError, RepoError, type PgErrorRule } from './pg-error'

/**
 * Every error out of the replace below is replaced with a clean Persian
 * `Error`, via the shared `sanitisePgError` dispatch (see `pg-error.ts`) —
 * the raw driver error's `.message` bakes in the full query text and must
 * never reach a caller or a log.
 */
const STAFF_SERVICES_ERROR_RULES: PgErrorRule[] = [
  { code: '23503', message: 'خدمت پیدا نشد' },
]

/** No named constraint on `staff` itself is worth surfacing yet — the fallback carries any other failure. */
const STAFF_ERROR_RULES: PgErrorRule[] = []

export async function createStaff(db: Db, input: { name: string; title?: string }) {
  const [row] = await db.insert(staff).values(input).returning()
  return row
}

/** Mirrors `updateService`: a conditional write, `RepoError` when no row comes back, sanitised. */
export async function updateStaff(
  db: Db,
  id: string,
  patch: { name?: string; title?: string | null },
) {
  let row: typeof staff.$inferSelect | undefined
  try {
    ;[row] = await db.update(staff).set(patch).where(eq(staff.id, id)).returning()
  } catch (err: unknown) {
    sanitisePgError(err, STAFF_ERROR_RULES, 'ذخیره‌ی پرسنل انجام نشد')
  }
  if (!row) throw new RepoError('پرسنل پیدا نشد')
  return row
}

/** Mirrors `archiveService`: hides the row from `listStaff` and `staffForService`, never deletes it. */
export async function archiveStaff(db: Db, id: string) {
  let row: typeof staff.$inferSelect | undefined
  try {
    ;[row] = await db
      .update(staff)
      .set({ archivedAt: new Date() })
      .where(eq(staff.id, id))
      .returning()
  } catch (err: unknown) {
    sanitisePgError(err, STAFF_ERROR_RULES, 'آرشیو کردن پرسنل انجام نشد')
  }
  if (!row) throw new RepoError('پرسنل پیدا نشد')
  return row
}

export async function listStaff(db: Db) {
  return db.select().from(staff).where(isNull(staff.archivedAt)).orderBy(asc(staff.name))
}

/**
 * Replaces the whole set for one staff member.
 *
 * Delete-then-insert rather than a diff: the admin screen posts the complete list of
 * ticked boxes, so a service missing from `serviceIds` means "unticked", and a diff
 * would have to infer that anyway.
 */
export async function setStaffServices(db: Db, staffId: string, serviceIds: string[]) {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(staffServices).where(eq(staffServices.staffId, staffId))
      if (serviceIds.length === 0) return
      await tx.insert(staffServices).values(serviceIds.map((serviceId) => ({ staffId, serviceId })))
    })
  } catch (err: unknown) {
    sanitisePgError(err, STAFF_SERVICES_ERROR_RULES, 'ذخیره‌ی خدمات پرسنل انجام نشد')
  }
}

export async function staffForService(db: Db, serviceId: string) {
  const rows = await db
    .select({ id: staff.id, name: staff.name, title: staff.title })
    .from(staffServices)
    .innerJoin(staff, eq(staff.id, staffServices.staffId))
    .where(and(eq(staffServices.serviceId, serviceId), isNull(staff.archivedAt)))
    .orderBy(asc(staff.name))
  return rows
}
