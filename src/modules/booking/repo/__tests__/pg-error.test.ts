import { describe, it, expect } from 'vitest'
import { sanitisePgError, RepoError, type PgErrorRule } from '../pg-error'

/**
 * Builds a fake driver error the way drizzle-orm actually throws one: the
 * top-level `Error.message` carries the full query text (with bound
 * params baked in, exactly what must never survive sanitising), while
 * `code`/`constraint` live on `.cause`, per `pgErrorInfo`.
 */
function driverError(code: string, constraint: string | undefined, wrapperMessage: string) {
  const err = new Error(wrapperMessage) as Error & { cause?: unknown }
  err.cause = { code, constraint }
  return err
}

describe('sanitisePgError', () => {
  it('throws the rule message when code and constraint both match', () => {
    const rules: PgErrorRule[] = [
      { code: '23505', constraint: 'things_uniq', message: 'قبلاً وجود دارد' },
    ]
    const err = driverError('23505', 'things_uniq', 'duplicate key value violates unique constraint')
    expect(() => sanitisePgError(err, rules, 'ذخیره انجام نشد')).toThrow('قبلاً وجود دارد')
  })

  it('matches any constraint when the rule omits one', () => {
    const rules: PgErrorRule[] = [
      { code: '23503', message: 'یافت نشد' },
    ]
    const err = driverError('23503', 'some_other_fk', 'foreign key violation')
    expect(() => sanitisePgError(err, rules, 'ذخیره انجام نشد')).toThrow('یافت نشد')
  })

  it('falls back to the generic message with cause, and drops the original message', () => {
    const rules: PgErrorRule[] = [
      { code: '23505', constraint: 'things_uniq', message: 'قبلاً وجود دارد' },
    ]
    const fakeParam = '09121234567-secret'
    const err = driverError('55000', undefined, `insert into contacts (...) values ('${fakeParam}')`)

    try {
      sanitisePgError(err, rules, 'ذخیره انجام نشد')
      throw new Error('expected sanitisePgError to throw')
    } catch (e) {
      const error = e as Error & { cause?: unknown }
      expect(error.message).toBe('ذخیره انجام نشد')
      expect(error.message).not.toContain(fakeParam)
      expect(error.cause).toEqual({ code: '55000', constraint: undefined })
    }
  })
})

describe('RepoError', () => {
  it('is what sanitisePgError throws, whichever branch fires', () => {
    const rules: PgErrorRule[] = [{ code: '23505', message: 'قبلاً وجود دارد' }]
    expect(() => sanitisePgError(driverError('23505', undefined, 'dup'), rules, 'ذخیره انجام نشد'))
      .toThrow(RepoError)
    expect(() => sanitisePgError(driverError('55000', undefined, 'other'), rules, 'ذخیره انجام نشد'))
      .toThrow(RepoError)
  })

  it('carries a stable name so a caller can recognise it across module copies', () => {
    expect(new RepoError('x').name).toBe('RepoError')
    expect(new RepoError('x')).toBeInstanceOf(Error)
  })
})
