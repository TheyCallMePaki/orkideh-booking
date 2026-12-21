import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { adminDevices, adminUsers } from '@/modules/booking/schema'
import { createDevice, knownDevice, parseDeviceCookie, revokeDevices, touchDevice, withDeviceToken } from '../devices'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })
afterEach(() => { vi.unstubAllEnvs() })

const NOW = new Date('2026-10-03T08:00:00Z')
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000)
const tok = (c: string) => c.repeat(43)

async function staff(phone = '+989120000001') {
  const [u] = await ctx.db.insert(adminUsers).values({ phone, name: 'منشی آزمایشی' }).returning()
  return u
}

// Spec 4b §4.2: one device cookie per browser, up to five staff members' tokens, newest first.
describe('the device cookie value', () => {
  it('keeps at most five well-formed tokens and drops anything else', () => {
    expect(parseDeviceCookie(undefined)).toEqual([])
    expect(parseDeviceCookie(`${tok('a')}.junk.${tok('b')}`)).toEqual([tok('a'), tok('b')])
    expect(parseDeviceCookie(['a', 'b', 'c', 'd', 'e', 'f'].map(tok).join('.'))).toEqual(['a', 'b', 'c', 'd', 'e'].map(tok))
  })

  it('puts a new token first, never twice, and pushes the oldest out past five', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map(tok)
    expect(withDeviceToken([], tok('z'))).toBe(tok('z'))
    expect(withDeviceToken(five, tok('z')).split('.')).toEqual([tok('z'), ...five.slice(0, 4)])
    expect(withDeviceToken(five, tok('c')).split('.')).toEqual(['c', 'a', 'b', 'd', 'e'].map(tok))
  })
})

describe('known browsers', () => {
  it('knows a browser for the staff member who logged in on it, and only for her', async () => {
    const a = await staff('+989120000001')
    const b = await staff('+989120000002')
    const d = await createDevice(ctx.db, a.id, NOW)
    expect(d.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await knownDevice(ctx.db, [tok('x'), d.token], a.id, days(1))).toBe(d.id)
    expect(await knownDevice(ctx.db, [d.token], b.id, days(1))).toBeNull()
    expect(await knownDevice(ctx.db, [], a.id, days(1))).toBeNull()
  })

  it('never stores the token itself', async () => {
    const a = await staff()
    const { token } = await createDevice(ctx.db, a.id, NOW)
    expect(JSON.stringify(await ctx.db.select().from(adminDevices))).not.toContain(token)
  })

  it('forgets a browser unused for 180 days, and a login there keeps it known', async () => {
    const a = await staff()
    const d = await createDevice(ctx.db, a.id, NOW)
    expect(await knownDevice(ctx.db, [d.token], a.id, days(179))).toBe(d.id)
    await touchDevice(ctx.db, d.id, days(179))
    expect(await knownDevice(ctx.db, [d.token], a.id, days(300))).toBe(d.id)
    expect(await knownDevice(ctx.db, [d.token], a.id, days(179 + 180))).toBeNull()
  })

  it('forgets every browser of a staff member at once', async () => {
    const a = await staff()
    const one = await createDevice(ctx.db, a.id, NOW)
    const two = await createDevice(ctx.db, a.id, NOW)
    expect(await revokeDevices(ctx.db, a.id, days(1))).toBe(2)
    expect(await revokeDevices(ctx.db, a.id, days(2))).toBe(0)
    expect(await knownDevice(ctx.db, [one.token, two.token], a.id, days(3))).toBeNull()
  })

  it('knows nothing in production with no AUTH_SECRET', async () => {
    const a = await staff()
    const d = await createDevice(ctx.db, a.id, NOW)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('AUTH_SECRET', '')
    expect(await knownDevice(ctx.db, [d.token], a.id, days(1))).toBeNull()
  })
})
