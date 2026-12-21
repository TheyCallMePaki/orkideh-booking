import { and, asc, eq, isNull, max } from 'drizzle-orm'
import { adminSessions, adminUsers } from '../schema'
import type { Db } from '../types'
import { normalizePhone } from '../lib/phone'
import { RepoError, sanitisePgError, type PgErrorRule } from '../repo/pg-error'
import { audit } from './audit'
import { revokeDevices } from './devices'
import { endAllSessions } from './sessions'

const NAME_MAX = 120
const PHONE_INVALID = 'شماره موبایل معتبر نیست'
const ALREADY = 'این شماره در فهرست کارکنان هست'
const NOT_LISTED = 'این شماره در فهرست کارکنان نیست'
const RULES: PgErrorRule[] = [{ code: '23505', message: ALREADY }]

/** The active staff row for a normalised phone, or null. */
export async function activeAdminByPhone(db: Db, phone: string): Promise<{ id: string; name: string } | null> {
  const [row] = await db
    .select({ id: adminUsers.id, name: adminUsers.name })
    .from(adminUsers)
    .where(and(eq(adminUsers.phone, phone), isNull(adminUsers.removedAt)))
    .limit(1)
  return row ?? null
}

/**
 * `npm run admin:add`: the only way onto the list (spec 4b §1). A removed number comes back
 * under its old row (its history keeps one name) with the name given now.
 */
export async function addAdminUser(
  db: Db,
  input: { phone: string; name: string },
  now: Date,
): Promise<{ id: string; phone: string; name: string; restored: boolean }> {
  const phone = normalizePhone(input.phone)
  if (!phone) throw new RepoError(PHONE_INVALID)
  const name = input.name.trim()
  if (name === '' || name.length > NAME_MAX) throw new RepoError('نام باید بین 1 و 120 نویسه باشد')
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(adminUsers).where(eq(adminUsers.phone, phone)).limit(1)
      if (existing && existing.removedAt === null) throw new RepoError(ALREADY)
      let id: string
      if (existing) {
        await tx.update(adminUsers).set({ removedAt: null, name }).where(eq(adminUsers.id, existing.id))
        id = existing.id
      } else {
        const [row] = await tx.insert(adminUsers).values({ phone, name, createdAt: now }).returning({ id: adminUsers.id })
        id = row.id
      }
      await audit(tx, { action: 'admin_added', at: now, subjectType: 'admin_user', subjectId: id })
      return { id, phone, name, restored: existing !== undefined }
    })
  } catch (err: unknown) {
    if (err instanceof RepoError) throw err
    sanitisePgError(err, RULES, 'ذخیره انجام نشد')
  }
}

/**
 * `npm run admin:remove`: off the list; in the same transaction every open session ends and every
 * known browser is forgotten, so an `admin:add` later starts with none (spec 4b §4.5).
 */
export async function removeAdminUser(
  db: Db,
  rawPhone: string,
  now: Date,
): Promise<{ name: string; endedSessions: number; revokedDevices: number }> {
  const phone = normalizePhone(rawPhone)
  if (!phone) throw new RepoError(PHONE_INVALID)
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .update(adminUsers)
        .set({ removedAt: now })
        .where(and(eq(adminUsers.phone, phone), isNull(adminUsers.removedAt)))
        .returning({ id: adminUsers.id, name: adminUsers.name })
      if (!user) throw new RepoError(NOT_LISTED)
      const endedSessions = await endAllSessions(tx, user.id, now)
      const revokedDevices = await revokeDevices(tx, user.id, now)
      await audit(tx, { action: 'admin_removed', at: now, subjectType: 'admin_user', subjectId: user.id })
      return { name: user.name, endedSessions, revokedDevices }
    })
  } catch (err: unknown) {
    if (err instanceof RepoError) throw err
    sanitisePgError(err, [], 'حذف انجام نشد')
  }
}

/** Who can log in now, with each one's last successful login: the top of «ورودها». */
export async function listAdminUsers(db: Db): Promise<{ id: string; phone: string; name: string; lastLoginAt: Date | null }[]> {
  return db
    .select({ id: adminUsers.id, phone: adminUsers.phone, name: adminUsers.name, lastLoginAt: max(adminSessions.createdAt) })
    .from(adminUsers)
    .leftJoin(adminSessions, eq(adminSessions.adminUserId, adminUsers.id))
    .where(isNull(adminUsers.removedAt))
    .groupBy(adminUsers.id)
    .orderBy(asc(adminUsers.name))
}
