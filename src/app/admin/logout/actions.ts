'use server'

import { redirect } from 'next/navigation'
import { getDb } from '@/db'
import { clearAdminCookie, requireAdmin } from '@/lib/admin-session'
import { logout } from '@/modules/booking/auth/login'

/** «خروج» (spec 4b §4.5): ends this session, clears the cookie, back to the login at /admin. */
export async function logoutAction(): Promise<void> {
  const admin = await requireAdmin()
  await logout(getDb(), admin, new Date())
  await clearAdminCookie()
  redirect('/admin')
}
