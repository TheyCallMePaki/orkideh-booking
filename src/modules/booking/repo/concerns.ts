import { and, asc, eq, isNull } from 'drizzle-orm'
import type { Db } from '../types'
import { concerns, services } from '../schema'
import { sanitisePgError, RepoError, type PgErrorRule } from './pg-error'

export type Concern = typeof concerns.$inferSelect

/** What a rendered concern link needs. Note: slug, not id. */
export type ConcernLink = {
  id: string
  title: string
  ctaText: string
  serviceSlug: string
}

/**
 * Every error out of the insert below is replaced with a clean Persian
 * `Error`, via the shared `sanitisePgError` dispatch (see `pg-error.ts`) —
 * the raw driver error's `.message` bakes in the full query text and must
 * never reach a caller or a log.
 */
const CONCERN_ERROR_RULES: PgErrorRule[] = [
  { code: '23503', message: 'خدمت پیدا نشد' },
  { code: '22001', message: 'متن طولانی‌تر از حد مجاز است' },
]

export async function createConcern(
  db: Db,
  input: { title: string; ctaText: string; serviceId: string; sortOrder?: number; active?: boolean },
): Promise<Concern> {
  try {
    const [row] = await db.insert(concerns).values({
      title: input.title,
      ctaText: input.ctaText,
      serviceId: input.serviceId,
      sortOrder: input.sortOrder ?? 0,
      active: input.active ?? true,
    }).returning()
    return row
  } catch (err: unknown) {
    sanitisePgError(err, CONCERN_ERROR_RULES, 'ذخیره‌ی لینک انجام نشد')
  }
}

/**
 * Active concerns whose service is still offered.
 *
 * The join on `archivedAt is null` is the point of this function: archiving a
 * service has to take its links down too, or the site advertises a treatment
 * that now answers 404.
 */
export async function listConcerns(db: Db): Promise<ConcernLink[]> {
  return db
    .select({
      id: concerns.id,
      title: concerns.title,
      ctaText: concerns.ctaText,
      serviceSlug: services.slug,
    })
    .from(concerns)
    .innerJoin(services, eq(concerns.serviceId, services.id))
    .where(and(eq(concerns.active, true), isNull(services.archivedAt)))
    .orderBy(asc(concerns.sortOrder), asc(concerns.title))
}

export async function deactivateConcern(db: Db, id: string): Promise<void> {
  const [row] = await db.update(concerns).set({ active: false })
    .where(eq(concerns.id, id))
    .returning()
  if (!row) throw new RepoError('لینک پیدا نشد')
}
