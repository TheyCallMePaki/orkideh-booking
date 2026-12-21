import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { getDb } from '@/db'
import { lookupSession, type AdminIdentity } from '@/modules/booking/auth/sessions'
import { ADMIN_LIMITS } from '@/modules/booking/auth/limits'
import { parseDeviceCookie, withDeviceToken } from '@/modules/booking/auth/devices'
import type { LoginClient } from '@/modules/booking/auth/login'
import { clientIp } from './client-ip'

/**
 * `__Host-`: the browser refuses it unless it is Secure, on path `/` and has no Domain, so no
 * subdomain can set or read it. Secure always: Chrome accepts it on http://localhost, which is
 * where `next dev` and the walk run. SameSite=Strict: the panel is reached by bookmark, never by
 * a link from another site, so a cross-site link to /admin simply shows the login, and no
 * cross-site POST carries the cookie (on top of Next's own Origin check on actions).
 */
export const ADMIN_COOKIE = '__Host-orkideh-admin'
const COOKIE = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const

/**
 * Who is logged in, or null. Not a check by itself: the layout uses it to decide whether to
 * draw the nav, the root page to choose between the login and the panel. Once per request.
 */
export const getAdmin = cache(async (): Promise<AdminIdentity | null> => {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value
  return token ? lookupSession(getDb(), token, new Date()) : null
})

/**
 * The check (spec 4b §4.1): the first statement of every admin page and every admin action
 * except the login form's two. Logged out, the answer is the ordinary 404, never a 403.
 */
export async function requireAdmin(): Promise<AdminIdentity> {
  const admin = await getAdmin()
  if (!admin) notFound()
  return admin
}

export async function setAdminCookie(token: string): Promise<void> {
  (await cookies()).set(ADMIN_COOKIE, token, { ...COOKIE, maxAge: ADMIN_LIMITS.sessionHours * 3600 })
}

export async function clearAdminCookie(): Promise<void> {
  (await cookies()).set(ADMIN_COOKIE, '', { ...COOKIE, maxAge: 0 })
}

/**
 * The device cookie (spec 4b §4.2): which staff members have logged in on this browser, as up to
 * five tokens. Same attributes as the session cookie, 180 days from the last login here. It opens
 * nothing; it only picks the browser count a code request and a guess belong to (§4.6). Logout
 * leaves it.
 */
export const DEVICE_COOKIE = '__Host-orkideh-device'

/** What the login reads off the request: the device cookie's tokens, and the trusted IP or null (§3.3). */
export async function readLoginClient(): Promise<LoginClient> {
  const deviceTokens = parseDeviceCookie((await cookies()).get(DEVICE_COOKIE)?.value)
  return { deviceTokens, ip: clientIp(await headers(), process.env.TRUSTED_IP_HEADER) }
}

/**
 * After a successful login: the session cookie, and the device cookie re-set for another 180
 * days, a new browser token first when the login added one. A browser with no token and none
 * new gets no device cookie.
 */
export async function setLoginCookies(
  login: { token: string; deviceToken: string | null },
  deviceTokens: string[],
): Promise<void> {
  await setAdminCookie(login.token)
  const value = login.deviceToken ? withDeviceToken(deviceTokens, login.deviceToken) : deviceTokens.join('.')
  if (value) (await cookies()).set(DEVICE_COOKIE, value, { ...COOKIE, maxAge: ADMIN_LIMITS.deviceCookieDays * 86_400 })
}
