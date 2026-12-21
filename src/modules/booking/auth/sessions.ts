import { randomBytes } from 'node:crypto'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { adminSessions, adminUsers } from '../schema'
import type { Db } from '../types'
import { authSecretAvailable, hmac } from './secret'
import { ADMIN_LIMITS } from './limits'

/** 32 random bytes as base64url is 43 characters; anything else in the cookie is refused before the database. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/

export type AdminIdentity = { sessionId: string; adminUserId: string; name: string }

/**
 * A new 12-hour session (absolute, not sliding: one shift). The token goes back once, for the
 * cookie; the row holds only `hmac('session', token)`, so a database read yields no usable
 * session.
 */
export async function createSession(db: Db, adminUserId: string, now: Date): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + ADMIN_LIMITS.sessionHours * 3_600_000)
  await db.insert(adminSessions).values({ adminUserId, tokenHash: hmac('session', token), createdAt: now, expiresAt })
  return { token, expiresAt }
}

/**
 * The lookup, every condition in the query itself: the hash, not expired, not ended, the user not
 * removed. Exported so a test can render its SQL.
 */
export function sessionLookupQuery(db: Db, tokenHash: string, now: Date) {
  return db
    .select({ sessionId: adminSessions.id, adminUserId: adminUsers.id, name: adminUsers.name })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminUserId))
    .where(and(
      eq(adminSessions.tokenHash, tokenHash),
      gt(adminSessions.expiresAt, now),
      isNull(adminSessions.endedAt),
      isNull(adminUsers.removedAt),
    ))
    .limit(1)
}

/** The session a cookie names, or null. Production with no usable secret finds nothing (fails closed). */
export async function lookupSession(db: Db, token: string, now: Date): Promise<AdminIdentity | null> {
  if (!TOKEN.test(token) || !authSecretAvailable()) return null
  const [row] = await sessionLookupQuery(db, hmac('session', token), now)
  return row ?? null
}

/** «خروج». True when this call ended it; a second logout of the same session changes nothing. */
export async function endSession(db: Db, sessionId: string, now: Date): Promise<boolean> {
  const rows = await db
    .update(adminSessions)
    .set({ endedAt: now, endReason: 'logout' })
    .where(and(eq(adminSessions.id, sessionId), isNull(adminSessions.endedAt)))
    .returning({ id: adminSessions.id })
  return rows.length > 0
}

/** `admin:remove`: every still-open session of the user ends now. Expired rows keep their derived "expired". */
export async function endAllSessions(db: Db, adminUserId: string, now: Date): Promise<number> {
  const rows = await db
    .update(adminSessions)
    .set({ endedAt: now, endReason: 'removed' })
    .where(and(eq(adminSessions.adminUserId, adminUserId), isNull(adminSessions.endedAt), gt(adminSessions.expiresAt, now)))
    .returning({ id: adminSessions.id })
  return rows.length
}
