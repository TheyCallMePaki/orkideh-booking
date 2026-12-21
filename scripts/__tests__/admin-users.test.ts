import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { run } from '../admin-users'

let ctx: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

const NOW = new Date('2026-10-03T08:00:00Z')

describe('the admin-users CLI', () => {
  it('adds, lists and removes, one line each', async () => {
    const out: string[] = []
    const say = (line: string) => { out.push(line) }
    expect(await run(['add', '09120000001', 'منشی', 'آزمایشی'], ctx.db, NOW, say)).toBe(0)
    expect(await run(['list'], ctx.db, NOW, say)).toBe(0)
    expect(await run(['remove', '09120000001'], ctx.db, NOW, say)).toBe(0)
    expect(out).toEqual([
      'added: منشی آزمایشی +989120000001',
      '+989120000001  منشی آزمایشی  last login: never',
      'removed: منشی آزمایشی; 0 open session(s) ended, 0 browser(s) forgotten',
    ])
  })

  it('prints a refusal and exits 1, and prints the usage and exits 2', async () => {
    const out: string[] = []
    expect(await run(['remove', '09120000001'], ctx.db, NOW, (l) => { out.push(l) })).toBe(1)
    expect(await run(['nonsense'], ctx.db, NOW, (l) => { out.push(l) })).toBe(2)
    expect(out).toEqual(['این شماره در فهرست کارکنان نیست', 'usage: admin-users.ts add <phone> <name> | remove <phone> | list'])
  })
})
