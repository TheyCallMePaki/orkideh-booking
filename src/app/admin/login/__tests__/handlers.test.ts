import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { RecordingNotifier, type Notifier } from '@/modules/booking/notify'
import { FormError } from '@/lib/admin-forms'
import { addAdminUser } from '@/modules/booking/auth/admin-users'
import { lookupSession } from '@/modules/booking/auth/sessions'
import type { LoginClient } from '@/modules/booking/auth/login'
import { requestCodeWith, verifyCodeWith } from '../handlers'
import { VERIFY_FAILED } from '../copy'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const NOW = new Date('2026-10-03T05:00:00Z')
const plus = (s: number) => new Date(NOW.getTime() + s * 1000)
const FAST = { now: NOW, floorMs: 0 }
const NEW_BROWSER: LoginClient = { deviceTokens: [], ip: null }
const staff = () => addAdminUser(ctx.db, { phone: '09120000001', name: 'منشی آزمایشی' }, plus(-60))

describe('requestCodeWith', () => {
  it('answers a staff number and a stranger alike; only the staff number gets an SMS, after the reply', async () => {
    await staff()
    const notifier = new RecordingNotifier()
    const tasks: (() => Promise<void>)[] = []
    const known = await requestCodeWith(ctx.db, notifier, { phone: '912 000 0001' }, NEW_BROWSER, (t) => { tasks.push(t) }, FAST)
    const stranger = await requestCodeWith(ctx.db, notifier, { phone: '912 999 9999' }, NEW_BROWSER, (t) => { tasks.push(t) }, FAST)
    expect(Object.keys(known)).toEqual(['challengeId'])
    expect(Object.keys(stranger)).toEqual(['challengeId'])
    expect(tasks).toHaveLength(1)
    expect(notifier.sent).toHaveLength(0)
    await tasks[0]()
    expect(notifier.sent).toHaveLength(1)
  })

  it('refuses a malformed number with the booking flow\'s line', async () => {
    await expect(requestCodeWith(ctx.db, new RecordingNotifier(), { phone: '12' }, NEW_BROWSER, () => {}, FAST))
      .rejects.toThrow(new FormError('شماره موبایل معتبر نیست'))
  })

  it('swallows a failed send inside the scheduled task: the module already reported it', async () => {
    await staff()
    const failing: Notifier = { send: async () => { throw new Error('provider down') } }
    const tasks: (() => Promise<void>)[] = []
    await requestCodeWith(ctx.db, failing, { phone: '912 000 0001' }, NEW_BROWSER, (t) => { tasks.push(t) }, FAST)
    await expect(tasks[0]()).resolves.toBeUndefined()
  })

  it('takes at least the 500 ms floor for a staff number and for a stranger', async () => {
    await staff()
    for (const phone of ['912 000 0001', '912 999 9999']) {
      const t0 = Date.now()
      await requestCodeWith(ctx.db, new RecordingNotifier(), { phone }, NEW_BROWSER, () => {}, { now: NOW })
      expect(Date.now() - t0).toBeGreaterThanOrEqual(500)
    }
  })
})

describe('verifyCodeWith', () => {
  it('refuses a malformed id or code with the one line', async () => {
    for (const input of [{ challengeId: 'x', code: '123456' }, { challengeId: '00000000-0000-4000-8000-000000000000', code: '12' }]) {
      await expect(verifyCodeWith(ctx.db, input, NEW_BROWSER, async () => {}, FAST)).rejects.toThrow(new FormError(VERIFY_FAILED))
    }
  })

  it('sets the cookies only for the right code: a live session, and a token for this new browser', async () => {
    await staff()
    const notifier = new RecordingNotifier()
    const tasks: (() => Promise<void>)[] = []
    const { challengeId } = await requestCodeWith(ctx.db, notifier, { phone: '912 000 0001' }, NEW_BROWSER, (t) => { tasks.push(t) }, FAST)
    await tasks[0]()
    const code = notifier.sent[0].params.code
    const set: { token: string; deviceToken: string | null }[] = []
    const setCookies = async (login: { token: string; deviceToken: string | null }) => { set.push(login) }
    await expect(verifyCodeWith(ctx.db, { challengeId, code: code === '000000' ? '000001' : '000000' }, NEW_BROWSER, setCookies, { now: plus(1), floorMs: 0 }))
      .rejects.toThrow(new FormError(VERIFY_FAILED))
    expect(set).toEqual([])
    await verifyCodeWith(ctx.db, { challengeId, code: ` ${code} ` }, NEW_BROWSER, setCookies, { now: plus(2), floorMs: 0 })
    expect(set).toHaveLength(1)
    expect(await lookupSession(ctx.db, set[0].token, plus(3))).not.toBeNull()
    expect(set[0].deviceToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it('takes at least the floor on a failure', async () => {
    const t0 = Date.now()
    await expect(verifyCodeWith(ctx.db, { challengeId: 'x', code: '1' }, NEW_BROWSER, async () => {}, { now: NOW })).rejects.toThrow()
    expect(Date.now() - t0).toBeGreaterThanOrEqual(500)
  })
})
