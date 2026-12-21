import { and, asc, eq } from 'drizzle-orm'
import type { Db } from '../types'
import { serviceAdvisories } from '../schema'
import { sanitisePgError, RepoError, type PgErrorRule } from './pg-error'

export type Advisory = typeof serviceAdvisories.$inferSelect

/**
 * Every error out of the insert below is replaced with a clean Persian
 * `Error`, via the shared `sanitisePgError` dispatch (see `pg-error.ts`) —
 * the raw driver error's `.message` bakes in the full query text and must
 * never reach a caller or a log.
 */
const ADVISORY_ERROR_RULES: PgErrorRule[] = [
  { code: '23503', message: 'خدمت پیدا نشد' },
  { code: '22001', message: 'متن طولانی‌تر از حد مجاز است' },
]

export async function createAdvisory(
  db: Db,
  input: { serviceId: string; text: string; sortOrder?: number },
): Promise<Advisory> {
  try {
    const [row] = await db.insert(serviceAdvisories).values({
      serviceId: input.serviceId,
      text: input.text,
      sortOrder: input.sortOrder ?? 0,
    }).returning()
    return row
  } catch (err: unknown) {
    sanitisePgError(err, ADVISORY_ERROR_RULES, 'ذخیره‌ی یادآوری انجام نشد')
  }
}

export async function listAdvisories(db: Db, serviceId: string): Promise<Advisory[]> {
  return db.select().from(serviceAdvisories)
    .where(and(
      eq(serviceAdvisories.serviceId, serviceId),
      eq(serviceAdvisories.active, true),
    ))
    .orderBy(asc(serviceAdvisories.sortOrder), asc(serviceAdvisories.createdAt))
}

export async function deactivateAdvisory(db: Db, id: string): Promise<void> {
  const [row] = await db.update(serviceAdvisories).set({ active: false })
    .where(eq(serviceAdvisories.id, id))
    .returning()
  if (!row) throw new RepoError('یادآوری پیدا نشد')
}
