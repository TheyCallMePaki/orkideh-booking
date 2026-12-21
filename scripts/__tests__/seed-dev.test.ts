import { describe, it, expect } from 'vitest'
import { assertLocalDatabase } from '../seed-dev'

describe('assertLocalDatabase', () => {
  it('lets the local dev database through', () => {
    for (const url of ['postgres://postgres@127.0.0.1:5433/postgres', 'postgresql://u:p@localhost:5433/orkideh', 'postgres://[::1]:5433/x']) {
      expect(assertLocalDatabase({ DATABASE_URL: url }), url).toBe(url)
    }
  })

  it('refuses any other host, so the test footer and the fake doctor never land on a real clinic', () => {
    for (const url of ['postgres://u:p@orkideh-db.liara.cloud:5432/postgres', 'postgres://u:p@127.0.0.1.evil.example:5432/x', 'postgres://u:p@localhost.example.com/x']) {
      expect(() => assertLocalDatabase({ DATABASE_URL: url }), url).toThrow(/local/)
    }
  })

  it('refuses a missing or unparsable url, and never prints it (it may carry a password)', () => {
    expect(() => assertLocalDatabase({})).toThrow(/DATABASE_URL/)
    try { assertLocalDatabase({ DATABASE_URL: 'not a url:secret' }) } catch (e) {
      expect((e as Error).message).not.toContain('secret')
      return
    }
    throw new Error('an unparsable url was let through')
  })
})
