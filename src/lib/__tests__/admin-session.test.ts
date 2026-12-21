import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { addAdminUser } from '@/modules/booking/auth/admin-users'
import { createSession, endSession, lookupSession } from '@/modules/booking/auth/sessions'

const state = vi.hoisted(() => ({
  db: null as unknown,
  cookie: undefined as string | undefined,
  device: undefined as string | undefined,
  headers: {} as Record<string, string>,
  set: vi.fn(),
}))
vi.mock('@/db', () => ({ getDb: () => state.db }))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = name === '__Host-orkideh-admin' ? state.cookie : name === '__Host-orkideh-device' ? state.device : undefined
      return value ? { name, value } : undefined
    },
    set: state.set,
  }),
  headers: async () => new Headers(state.headers),
}))

import {
  ADMIN_COOKIE, DEVICE_COOKIE, clearAdminCookie, getAdmin, readLoginClient, requireAdmin, setAdminCookie, setLoginCookies,
} from '../admin-session'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb(); state.db = ctx.db })
afterAll(async () => { await ctx.close() })
beforeEach(async () => {
  await ctx.reset()
  state.cookie = undefined
  state.device = undefined
  state.headers = {}
  state.set.mockClear()
  vi.unstubAllEnvs()
})

const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }

describe('the admin session', () => {
  it('is nobody without the cookie, and requireAdmin is the 404 signal', async () => {
    expect(await getAdmin()).toBeNull()
    await expect(requireAdmin()).rejects.toMatchObject(NOT_FOUND)
  })

  it('is the staff member a live session belongs to', async () => {
    const u = await addAdminUser(ctx.db, { phone: '09120000001', name: 'منشی آزمایشی' }, new Date())
    state.cookie = (await createSession(ctx.db, u.id, new Date())).token
    await expect(requireAdmin()).resolves.toMatchObject({ adminUserId: u.id, name: 'منشی آزمایشی' })
  })

  it('is a 404 once the session has ended', async () => {
    const u = await addAdminUser(ctx.db, { phone: '09120000001', name: 'منشی آزمایشی' }, new Date())
    const { token } = await createSession(ctx.db, u.id, new Date())
    await endSession(ctx.db, (await lookupSession(ctx.db, token, new Date()))!.sessionId, new Date())
    state.cookie = token
    await expect(requireAdmin()).rejects.toMatchObject(NOT_FOUND)
  })

  it('sets the cookie httpOnly, Secure, SameSite=Strict, path / for 12 hours, and clears it the same way', async () => {
    await setAdminCookie('t'.repeat(43))
    await clearAdminCookie()
    const attrs = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' }
    expect(state.set.mock.calls).toEqual([
      [ADMIN_COOKIE, 't'.repeat(43), { ...attrs, maxAge: 12 * 3600 }],
      [ADMIN_COOKIE, '', { ...attrs, maxAge: 0 }],
    ])
  })

  // Spec 4b §3.3, §4.2: what the login reads off the request, and the device cookie it leaves.
  it('reads the device cookie\'s tokens, and the IP only from the header the deploy names', async () => {
    const tok = 'd'.repeat(43)
    state.device = `${tok}.junk`
    state.headers = { 'x-real-ip': '198.51.100.23', 'x-forwarded-for': '203.0.113.9' }
    expect(await readLoginClient()).toEqual({ deviceTokens: [tok], ip: null }) // no header named yet
    vi.stubEnv('TRUSTED_IP_HEADER', 'X-Real-IP')
    expect(await readLoginClient()).toEqual({ deviceTokens: [tok], ip: '198.51.100.23' })
  })

  it('re-sets the device cookie for 180 days after a login, a new browser token first', async () => {
    const old = 'o'.repeat(43)
    const fresh = 'n'.repeat(43)
    await setLoginCookies({ token: 't'.repeat(43), deviceToken: fresh }, [old])
    await setLoginCookies({ token: 't'.repeat(43), deviceToken: null }, [old])
    await setLoginCookies({ token: 't'.repeat(43), deviceToken: null }, [])
    const device = { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 180 * 86_400 }
    expect(state.set.mock.calls.filter(([name]) => name === DEVICE_COOKIE)).toEqual([
      [DEVICE_COOKIE, `${fresh}.${old}`, device],
      [DEVICE_COOKIE, old, device],
    ])
    expect(state.set.mock.calls.filter(([name]) => name === ADMIN_COOKIE)).toHaveLength(3)
  })
})
