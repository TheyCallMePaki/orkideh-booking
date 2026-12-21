import { describe, it, expect } from 'vitest'
import { redact, assertDatabaseUrl } from '../migrate'

describe('redact', () => {
  it('hides both the username and the password', () => {
    const hidden = redact('postgres://user:pass@host:5432/relstatus')
    expect(hidden).toBe('postgres://***@host:5432/relstatus')
    expect(hidden).not.toContain('user')
    expect(hidden).not.toContain('pass')
  })

  it('leaves a url with no credentials untouched', () => {
    expect(redact('postgres://host:5432/relstatus')).toBe('postgres://host:5432/relstatus')
  })

  it('never lets the account id in a managed-Postgres username leak either', () => {
    // Managed Postgres providers often key the username to an account id —
    // redacting only the password would still leak that.
    const hidden = redact('postgres://acct_9f2a1:s3cr3t@db.example.com:5432/app')
    expect(hidden).not.toContain('acct_9f2a1')
    expect(hidden).not.toContain('s3cr3t')
  })
})

describe('assertDatabaseUrl', () => {
  it('refuses a missing DATABASE_URL rather than guessing one', () => {
    expect(() => assertDatabaseUrl({})).toThrow('DATABASE_URL is not set')
  })

  it('refuses a non-postgres url', () => {
    expect(() => assertDatabaseUrl({ DATABASE_URL: 'mysql://x' })).toThrow(
      'DATABASE_URL is not a postgres:// url',
    )
  })

  it('accepts a well-formed postgres:// url', () => {
    const url = 'postgres://user:pass@host:5432/db'
    expect(assertDatabaseUrl({ DATABASE_URL: url })).toBe(url)
  })
})
