import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createTestDb } from './testDb'

let ctx: Awaited<ReturnType<typeof createTestDb>>

beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })

describe('test harness', () => {
  it('boots a database and applies migrations', async () => {
    const rows = await ctx.db.execute('select 1 as one')
    expect(rows).toBeTruthy()
  })
})
