import { and, eq, isNull, isNotNull, asc, type SQL } from 'drizzle-orm'
import { services } from '../schema'
import type { Db } from '../types'
import { sanitisePgError, RepoError, type PgErrorRule } from './pg-error'

export type ServiceInput = {
  name: string
  slug: string
  durationMinutes: number
  priceToman: number
  bufferBeforeMinutes?: number
  bufferAfterMinutes?: number
  priceBasis?: 'fixed' | 'per_session'
  notFor?: string | null
  maxActivePerPhone?: number | null
}

/**
 * Persian message for both the malformed-slug database check (`23514` on
 * `services_slug_format`) and the admin form's own pre-database validation
 * in `parse-service.ts` — kept as one string so the two never drift apart.
 */
const SLUG_FORMAT_MESSAGE = 'نشانی صفحه فقط می‌تواند حروف انگلیسی کوچک، عدد و خط تیره باشد'

/**
 * Every error out of the insert/update below is replaced with a clean Persian
 * `Error`, via the shared `sanitisePgError` dispatch (see `pg-error.ts`) —
 * the raw driver error's `.message` bakes in the full query text and must
 * never reach a caller or a log.
 */
const SERVICE_ERROR_RULES: PgErrorRule[] = [
  { code: '23505', constraint: 'services_slug_uniq', message: 'این نشانی صفحه قبلاً استفاده شده' },
  { code: '23514', constraint: 'services_slug_format', message: SLUG_FORMAT_MESSAGE },
]

export async function createService(db: Db, input: ServiceInput) {
  try {
    const [row] = await db.insert(services).values(input).returning()
    return row
  } catch (err: unknown) {
    sanitisePgError(err, SERVICE_ERROR_RULES, 'ذخیره‌ی خدمت انجام نشد')
  }
}

/**
 * Archived services stay out of every picker but remain readable for old bookings.
 *
 * Two whole statements rather than a conditional `.where()`: Drizzle's builder fixes
 * the clause order, so `.where()` after `.orderBy()` does not type-check.
 */
export async function listServices(db: Db, opts: { includeArchived?: boolean } = {}) {
  if (opts.includeArchived) {
    return db.select().from(services).orderBy(asc(services.name))
  }
  return db
    .select()
    .from(services)
    .where(isNull(services.archivedAt))
    .orderBy(asc(services.name))
}

/**
 * The shared shape behind `serviceBySlug` and `serviceById`: an active
 * (non-archived) service matching one extra condition, or `null` for no
 * match. Both callers only differ in which column they match on.
 */
async function activeService(db: Db, cond: SQL): Promise<typeof services.$inferSelect | null> {
  const rows = await db
    .select()
    .from(services)
    .where(and(cond, isNull(services.archivedAt)))
    .limit(1)
  return rows[0] ?? null
}

/**
 * The public lookup behind /nobat/<slug>.
 *
 * Archived and unknown both return null so the route above can answer one
 * 404 for both. Do not split these into two outcomes — the difference is
 * information about the clinic that a stranger has no business reading.
 */
export async function serviceBySlug(db: Db, slug: string): Promise<typeof services.$inferSelect | null> {
  return activeService(db, eq(services.slug, slug))
}

/**
 * The same two-outcomes-as-one rule as `serviceBySlug`, for callers that
 * already hold an id (the booking write, the availability loader). Archived
 * and unknown are both `null`; the caller answers one refusal for both.
 */
export async function serviceById(db: Db, id: string): Promise<typeof services.$inferSelect | null> {
  return activeService(db, eq(services.id, id))
}

export async function updateService(db: Db, id: string, patch: Partial<ServiceInput>) {
  let row: typeof services.$inferSelect | undefined
  try {
    ;[row] = await db.update(services).set(patch).where(eq(services.id, id)).returning()
  } catch (err: unknown) {
    sanitisePgError(err, SERVICE_ERROR_RULES, 'ذخیره‌ی خدمت انجام نشد')
  }
  if (!row) throw new RepoError('خدمت پیدا نشد')
  return row
}

export async function archiveService(db: Db, id: string) {
  const [row] = await db
    .update(services)
    .set({ archivedAt: new Date() })
    .where(eq(services.id, id))
    .returning()
  if (!row) throw new RepoError('خدمت پیدا نشد')
  return row
}

/**
 * The way back from `archiveService`. Conditional on `archivedAt IS NOT
 * NULL` so the write itself, not a separate lookup, is what tells an unknown
 * id and an already-active one apart from a real restore — both leave
 * `RETURNING` empty, and both answer the same «خدمت پیدا نشد» a منشی reads
 * as "there's nothing archived by that id to bring back".
 *
 * The slug stays reserved across the archive/restore round trip — it was
 * never freed on archive, so a second service can never have grabbed it out
 * from under a later restore.
 */
export async function unarchiveService(db: Db, id: string) {
  let row: typeof services.$inferSelect | undefined
  try {
    ;[row] = await db
      .update(services)
      .set({ archivedAt: null })
      .where(and(eq(services.id, id), isNotNull(services.archivedAt)))
      .returning()
  } catch (err: unknown) {
    sanitisePgError(err, SERVICE_ERROR_RULES, 'بازگردانی خدمت انجام نشد')
  }
  if (!row) throw new RepoError('خدمت پیدا نشد')
  return row
}
