import { and, desc, eq, gte, inArray } from 'drizzle-orm'
import { adminSessions, adminUsers, auditLog } from '../schema'
import type { Db } from '../types'

export type AuditAction =
  | 'login_code_requested' | 'login_succeeded' | 'login_failed' | 'login_locked'
  | 'logout' | 'admin_added' | 'admin_removed'

/**
 * Appends one row. Nothing in this codebase updates or deletes `audit_log` (audit.test.ts sweeps
 * for it). It never holds a code, a token, a کد ملی or a search term (Spec B §2): only who, what,
 * when and which row.
 */
export async function audit(
  db: Db,
  e: {
    action: AuditAction
    at: Date
    actorAdminId?: string | null
    subjectType?: string
    subjectId?: string
    /** From the header the deploy trusts (spec 4b §3.3); read only, never decided on. */
    ip?: string | null
    /** The known browser a login row belongs to; null for any other (spec 4b §4.6). */
    deviceId?: string | null
  },
): Promise<void> {
  await db.insert(auditLog).values({
    at: e.at,
    action: e.action,
    actorAdminId: e.actorAdminId ?? null,
    subjectType: e.subjectType ?? null,
    subjectId: e.subjectId ?? null,
    ip: e.ip ?? null,
    deviceId: e.deviceId ?? null,
  })
}

export type SessionEnd = 'logout' | 'expired' | 'removed' | 'open'
export type LoginHistoryRow =
  | { kind: 'session'; name: string; startedAt: Date; endedAt: Date | null; end: SessionEnd }
  | { kind: 'failed' | 'locked'; name: string; at: Date }

/**
 * «ورودها» (spec 4b §5): one row per session and one per failed try or lock since `since`,
 * newest first. Removed staff keep their name here. "Who was last on shift" is the top session.
 */
export async function loginHistory(db: Db, since: Date, now: Date): Promise<LoginHistoryRow[]> {
  const sessions = await db
    .select({
      name: adminUsers.name, startedAt: adminSessions.createdAt, expiresAt: adminSessions.expiresAt,
      endedAt: adminSessions.endedAt, endReason: adminSessions.endReason,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminUserId))
    .where(gte(adminSessions.createdAt, since))
  const attempts = await db
    .select({ name: adminUsers.name, action: auditLog.action, at: auditLog.at })
    .from(auditLog)
    .innerJoin(adminUsers, eq(adminUsers.id, auditLog.actorAdminId))
    .where(and(inArray(auditLog.action, ['login_failed', 'login_locked']), gte(auditLog.at, since)))
    .orderBy(desc(auditLog.at))

  const rows: { at: number; row: LoginHistoryRow }[] = []
  for (const s of sessions) {
    const end: SessionEnd = s.endReason === 'logout' || s.endReason === 'removed'
      ? s.endReason
      : s.expiresAt <= now ? 'expired' : 'open'
    const endedAt = s.endedAt ?? (end === 'expired' ? s.expiresAt : null)
    rows.push({ at: s.startedAt.getTime(), row: { kind: 'session', name: s.name, startedAt: s.startedAt, endedAt, end } })
  }
  for (const a of attempts) {
    rows.push({ at: a.at.getTime(), row: { kind: a.action === 'login_locked' ? 'locked' : 'failed', name: a.name, at: a.at } })
  }
  return rows.sort((x, y) => y.at - x.at).map((r) => r.row)
}
