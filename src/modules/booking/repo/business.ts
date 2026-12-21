import { eq } from 'drizzle-orm'
import { businesses } from '../schema'
import { BUSINESS_ID, DEFAULT_SETTINGS, type BusinessSettings } from '../config'
import type { Db } from '../types'
import { sanitisePgError } from './pg-error'

/**
 * Reads the settings singleton, creating it on first call.
 *
 * `onConflictDoNothing` rather than a check-then-insert: two requests on a cold
 * deploy would both see no row and both insert.
 *
 * The stored JSON is laid over `DEFAULT_SETTINGS` on the way out. A row written
 * before a key existed (the phase 1 dev database, every future deploy that adds
 * a setting) would otherwise hand `undefined` to arithmetic that expected a
 * number, and nothing would throw — `gt(expiresAt, now)` with an `Invalid Date`
 * is simply false. Stored values win; defaults only fill holes.
 */
export async function getBusiness(db: Db) {
  await db
    .insert(businesses)
    .values({ id: BUSINESS_ID, settings: DEFAULT_SETTINGS })
    .onConflictDoNothing()
  const [row] = await db.select().from(businesses).where(eq(businesses.id, BUSINESS_ID))
  return { ...row, settings: { ...DEFAULT_SETTINGS, ...row.settings } }
}

/** Merges a patch into settings. Unlisted keys keep their current value. */
export async function updateSettings(db: Db, patch: Partial<BusinessSettings>) {
  const current = await getBusiness(db)
  const [row] = await db
    .update(businesses)
    .set({ settings: { ...current.settings, ...patch } })
    .where(eq(businesses.id, BUSINESS_ID))
    .returning()
  return row
}

export type BusinessInfo = {
  name: string
  phone: string | null
  instagram: string | null
  address: string | null
}

/**
 * Writes the four public contact fields in one statement. An upsert rather
 * than update-after-getBusiness: the row may not exist yet on a cold deploy,
 * and a read followed by a write is the race the reviews keep finding. Every
 * field is written, `null` included — the admin form is the whole truth.
 */
export async function updateBusinessInfo(db: Db, info: BusinessInfo) {
  let rows: (typeof businesses.$inferSelect)[] = []
  try {
    rows = await db
      .insert(businesses)
      .values({ id: BUSINESS_ID, settings: DEFAULT_SETTINGS, ...info })
      .onConflictDoUpdate({ target: businesses.id, set: info })
      .returning()
  } catch (err: unknown) {
    // The caught error's `.message` carries the query and every bound value;
    // only the SQLSTATE and constraint name survive, via sanitisePgError.
    sanitisePgError(err, [], 'ذخیره‌ی اطلاعات کلینیک انجام نشد')
  }
  const row = rows[0]
  if (!row) throw new Error('updateBusinessInfo returned no row')
  return row
}
