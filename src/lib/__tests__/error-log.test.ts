import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { errorLog } from '@/modules/booking/schema'

const state = vi.hoisted(() => ({ db: null as unknown, down: false }))
vi.mock('@/db', () => ({
  getDb: () => {
    if (state.down) throw new Error('database down: +989121234567')
    return state.db
  },
}))

import { recordRequestError, recordUnexpected, reportFailure } from '../error-log'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb(); state.db = ctx.db })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset(); state.down = false })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

const CONTEXT = { routePath: '/app/nobat/[slug]/page', routeType: 'render' }
const rows = () => ctx.db.select().from(errorLog)

describe('recordRequestError (onRequestError)', () => {
  it('writes the route pattern, the route type and the error name, never the message', async () => {
    const err = Object.assign(new TypeError('phone=+989121234567 national=0012345678'), { digest: 'abc123' })
    await recordRequestError(err, CONTEXT)
    const all = await rows()
    expect(all.map((r) => [r.source, r.kind, r.count, r.lastDigest])).toEqual([['/app/nobat/[slug]/page', 'render:TypeError', 1, 'abc123']])
    expect(JSON.stringify(all)).not.toMatch(/989121234567|0012345678/)
  })

  it('skips Next\'s own not-found and redirect signals', async () => {
    await recordRequestError(Object.assign(new Error('x'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }), CONTEXT)
    await recordRequestError(Object.assign(new Error('x'), { digest: 'NEXT_REDIRECT;replace;/admin;307;' }), CONTEXT)
    expect(await rows()).toHaveLength(0)
  })

  it('never throws when it cannot write, and logs the name only', async () => {
    state.down = true
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(recordRequestError(new Error('boom +989121234567'), CONTEXT)).resolves.toBeUndefined()
    expect(spy).toHaveBeenCalledWith('[error-log] not recorded', { name: 'Error' })
    expect(JSON.stringify(spy.mock.calls)).not.toContain('989121234567')
  })
})

describe('the other writers', () => {
  it('records a handled failure under its source', async () => {
    await reportFailure('sms_failed', 'otp:booking')
    expect((await rows()).map((r) => [r.source, r.kind])).toEqual([['otp:booking', 'sms_failed']])
  })

  it('records an error an action caught, by name, when a database is configured', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://127.0.0.1:5433/test')
    recordUnexpected('actions/panel', new RangeError('secret +989121234567'))
    await vi.waitFor(async () => { expect(await rows()).toHaveLength(1) })
    const all = await rows()
    expect(all.map((r) => [r.source, r.kind])).toEqual([['actions/panel', 'action:RangeError']])
    expect(JSON.stringify(all)).not.toContain('989121234567')
  })

  it('does nothing for a caught error when no database is configured', async () => {
    vi.stubEnv('DATABASE_URL', '')
    recordUnexpected('actions/panel', new Error('x'))
    await new Promise((r) => setTimeout(r, 50))
    expect(await rows()).toHaveLength(0)
  })
})
