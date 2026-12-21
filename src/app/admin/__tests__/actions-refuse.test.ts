import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { adminSessions, concerns, services, staff, timeOff } from '@/modules/booking/schema'
import { dirname, join, relative, sep } from 'node:path'
import { walk } from '@/__tests__/sweep'

const ADMIN = join(process.cwd(), 'src', 'app', 'admin')

const state = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/db', () => ({ getDb: () => state.db }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => {} }) }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb(); state.db = ctx.db })
afterAll(async () => { await ctx.close() })

/** Every action module the panel has, but the login's; the last test fails until a new one is added here. */
const MODULES: Record<string, () => Promise<Record<string, unknown>>> = {
  services: () => import('@/app/admin/services/actions'),
  staff: () => import('@/app/admin/staff/actions'),
  hours: () => import('@/app/admin/hours/actions'),
  concerns: () => import('@/app/admin/concerns/actions'),
  clinic: () => import('@/app/admin/clinic/actions'),
  logout: () => import('@/app/admin/logout/actions'),
}

/** A form that would pass most parsers, so a missing check would reach the database, not a refusal. */
function form() {
  const fd = new FormData()
  for (const [k, v] of Object.entries({
    id: '00000000-0000-4000-8000-000000000000', name: 'آزمایش', slug: 'azmayesh', durationMinutes: '30',
    priceToman: '1000', priceBasis: 'fixed', title: 'آزمایش', ctaText: 'آزمایش', text: 'آزمایش',
  })) fd.set(k, v)
  return fd
}

describe('every admin action refuses without a session', () => {
  for (const [name, load] of Object.entries(MODULES)) {
    it(`${name}: every export answers with the 404 signal`, async () => {
      const mod = await load()
      const fns = Object.entries(mod).filter(([, v]) => typeof v === 'function') as [string, (...a: unknown[]) => Promise<unknown>][]
      expect(fns.length).toBeGreaterThan(0)
      for (const [fname, fn] of fns) {
        await expect(fn({}, form()), fname).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
      }
    })
  }

  // 4b review M4: the list above is by hand, so it is held to the files. The login's two actions
  // answer without a session by design (require-admin.test.ts pins them).
  it('covers every actions.ts under src/app/admin but the login\'s', () => {
    const dirs = walk(ADMIN).filter((f) => f.endsWith(`${sep}actions.ts`) && !f.split(sep).includes('__tests__'))
      .map((f) => relative(ADMIN, dirname(f))).filter((d) => d !== 'login')
    expect(Object.keys(MODULES).sort()).toEqual(dirs.sort())
  })

  it('wrote nothing', async () => {
    for (const table of [services, staff, concerns, timeOff, adminSessions]) {
      expect(await ctx.db.select().from(table)).toHaveLength(0)
    }
  })
})
