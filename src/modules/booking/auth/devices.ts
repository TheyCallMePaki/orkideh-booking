import { randomBytes } from 'node:crypto'
import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm'
import { adminDevices } from '../schema'
import type { Db } from '../types'
import { authSecretAvailable, hmac } from './secret'
import { ADMIN_LIMITS } from './limits'

/** 32 random bytes as base64url is 43 characters, as a session token. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/
const DAY_MS = 86_400_000

/**
 * The device cookie's value (spec 4b §4.2): up to five tokens joined by `.`, newest first, one per
 * staff member who has logged in on this browser. A malformed token is dropped and a longer list
 * is cut, so a crafted cookie costs at most five hashes and is never trusted as a whole.
 */
export function parseDeviceCookie(value: string | undefined): string[] {
  if (!value) return []
  return value.split('.').filter((t) => TOKEN.test(t)).slice(0, ADMIN_LIMITS.deviceTokensPerBrowser)
}

/** The cookie's next value: `token` first, the rest after it once, the oldest past five dropped. */
export function withDeviceToken(tokens: string[], token: string): string {
  return [token, ...tokens.filter((t) => t !== token)].slice(0, ADMIN_LIMITS.deviceTokensPerBrowser).join('.')
}

/**
 * A browser becomes known to a staff member after a successful login on it (spec 4b §4.4). The
 * token goes back once, for the cookie; the row holds only `hmac('device', token)`.
 */
export async function createDevice(db: Db, adminUserId: string, now: Date): Promise<{ id: string; token: string }> {
  const token = randomBytes(32).toString('base64url')
  const [row] = await db
    .insert(adminDevices)
    .values({ adminUserId, tokenHash: hmac('device', token), createdAt: now, lastUsedAt: now })
    .returning({ id: adminDevices.id })
  return { id: row.id, token }
}

/**
 * Which of a cookie's tokens is a known browser of this staff member: not revoked, and used within
 * 180 days. Null when none is, and in production with no usable secret. Another staff member's
 * token in the same cookie says nothing about this one. It decides only which count a request
 * belongs to (spec 4b §4.6), never whether anyone is logged in.
 */
export async function knownDevice(db: Db, tokens: string[], adminUserId: string, now: Date): Promise<string | null> {
  const valid = tokens.filter((t) => TOKEN.test(t)).slice(0, ADMIN_LIMITS.deviceTokensPerBrowser)
  if (valid.length === 0 || !authSecretAvailable()) return null
  const [row] = await db
    .select({ id: adminDevices.id })
    .from(adminDevices)
    .where(and(
      inArray(adminDevices.tokenHash, valid.map((t) => hmac('device', t))),
      eq(adminDevices.adminUserId, adminUserId),
      isNull(adminDevices.revokedAt),
      gt(adminDevices.lastUsedAt, new Date(now.getTime() - ADMIN_LIMITS.deviceCookieDays * DAY_MS)),
    ))
    .orderBy(desc(adminDevices.lastUsedAt))
    .limit(1)
  return row?.id ?? null
}

/** A login from a known browser keeps it known for another 180 days. */
export async function touchDevice(db: Db, deviceId: string, now: Date): Promise<void> {
  await db.update(adminDevices).set({ lastUsedAt: now }).where(eq(adminDevices.id, deviceId))
}

/** `admin:remove`: every browser of the user is forgotten. Returns how many were still known. */
export async function revokeDevices(db: Db, adminUserId: string, now: Date): Promise<number> {
  const rows = await db
    .update(adminDevices)
    .set({ revokedAt: now })
    .where(and(eq(adminDevices.adminUserId, adminUserId), isNull(adminDevices.revokedAt)))
    .returning({ id: adminDevices.id })
  return rows.length
}
