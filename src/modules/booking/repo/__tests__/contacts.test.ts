import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { createTestDb } from '@/db/__tests__/testDb'
import { findContactByPhone, upsertContact } from '../contacts'

let ctx: Awaited<ReturnType<typeof createTestDb>>

beforeAll(async () => { ctx = await createTestDb() })
afterAll(async () => { await ctx.close() })
beforeEach(async () => { await ctx.reset() })

describe('contacts', () => {
  it('stores a contact with a canonical phone', async () => {
    const c = await upsertContact(ctx.db, { phone: '۰۹۱۲۱۲۳۴۵۶۷', name: 'سارا' })
    expect(c.phone).toBe('+989121234567')
    expect(c.name).toBe('سارا')
  })

  it('returns the same contact for the same number written differently', async () => {
    const a = await upsertContact(ctx.db, { phone: '09121234567', name: 'سارا' })
    const b = await upsertContact(ctx.db, { phone: '+98 912 123 4567' })
    expect(b.id).toBe(a.id)
  })

  it('fills in a name that was missing, and never blanks an existing one', async () => {
    await upsertContact(ctx.db, { phone: '09121234567' })
    const named = await upsertContact(ctx.db, { phone: '09121234567', name: 'سارا' })
    expect(named.name).toBe('سارا')
    const anonymous = await upsertContact(ctx.db, { phone: '09121234567' })
    expect(anonymous.name).toBe('سارا')
  })

  it('does not overwrite a stored name when a later upsert sends a blank one', async () => {
    await upsertContact(ctx.db, { phone: '09121234567', name: 'سارا' })
    const again = await upsertContact(ctx.db, { phone: '09121234567', name: '   ' })
    expect(again.name).toBe('سارا')
  })

  it('rejects an unusable phone number', async () => {
    await expect(upsertContact(ctx.db, { phone: '0212345678' })).rejects.toThrow(
      'شماره موبایل معتبر نیست',
    )
    await expect(upsertContact(ctx.db, { phone: '0212345678' })).rejects.toThrow(
      /^(?!.*0212345678)/,
    )
  })

  it('findContactByPhone normalises and returns the row, or null', async () => {
    const c = await upsertContact(ctx.db, { phone: '09121234567', name: 'مریم' })
    expect(await findContactByPhone(ctx.db, '+98 912 123 4567')).toMatchObject({ id: c.id, name: 'مریم' })
    expect(await findContactByPhone(ctx.db, '09129999999')).toBeNull()
    expect(await findContactByPhone(ctx.db, 'nonsense')).toBeNull()
  })
})

describe('contacts — national id', () => {
  it('stores a national id normalised to Latin digits', async () => {
    const c = await upsertContact(ctx.db, {
      phone: '09121234567', name: 'مریم ر', nationalId: '۱۲۳۴۵۶۷۸۹۱',
    })
    expect(c.nationalId).toBe('1234567891')
  })

  it('refuses an invalid national id rather than storing it', async () => {
    await expect(
      upsertContact(ctx.db, {
        phone: '09121234568', name: 'بد', nationalId: '1111111111',
      }),
    ).rejects.toThrow()
  })

  it('leaves the national id null when none is given', async () => {
    const c = await upsertContact(ctx.db, { phone: '09121234569', name: 'بی‌کد' })
    expect(c.nationalId).toBeNull()
  })

  it('refuses to give one national id to two different people', async () => {
    await upsertContact(ctx.db, {
      phone: '09121110000', name: 'الف', nationalId: '1234567891',
    })
    await expect(
      upsertContact(ctx.db, {
        phone: '09122220000', name: 'ب', nationalId: '1234567891',
      }),
    ).rejects.toThrow()
  })

  it('never puts the national id in the error message when a duplicate is rejected', async () => {
    await upsertContact(ctx.db, {
      phone: '09126660000', name: 'الف', nationalId: '1234567891',
    })
    await expect(
      upsertContact(ctx.db, {
        phone: '09127770000', name: 'ب', nationalId: '1234567891',
      }),
    // [\s\S] instead of dotAll `.`+`/s`: this repo's tsconfig targets ES2017,
    // which rejects the dotAll flag at the type-check level even though it
    // runs fine at test time — same "digits nowhere in the message, even
    // across a newline" guarantee, without the ES2018-only syntax.
    ).rejects.toThrow(/^(?![\s\S]*1234567891)[\s\S]*$/)
  })

  // Adult patients each have their own phone and their own کد ملی, so one
  // contact holding two people's ids is not expected. This guard exists so that
  // if that assumption is ever wrong, it surfaces as an error the منشی can see
  // rather than as a health record quietly attached to the wrong identity.
  it('refuses to replace an existing national id with a different one', async () => {
    await upsertContact(ctx.db, {
      phone: '09124440000', name: 'مادر', nationalId: '1234567891',
    })
    await expect(
      upsertContact(ctx.db, {
        phone: '09124440000', name: 'دختر', nationalId: '0084575948',
      }),
    ).rejects.toThrow('کد ملی این پرونده با کد ملی واردشده فرق دارد')
  })

  it('accepts the same national id again on the same contact', async () => {
    await upsertContact(ctx.db, {
      phone: '09125550000', name: 'مریم', nationalId: '1234567891',
    })
    const again = await upsertContact(ctx.db, {
      phone: '09125550000', name: 'مریم رضایی', nationalId: '۱۲۳۴۵۶۷۸۹۱',
    })
    expect(again.nationalId).toBe('1234567891')
    expect(again.name).toBe('مریم رضایی')
  })

  it('never puts the national id in the error message when it is rejected', async () => {
    // An error that echoes the value back has just written a national id into
    // the log. Absent from the message, not merely absent from the UI.
    await expect(
      upsertContact(ctx.db, {
        phone: '09123330000', name: 'بد', nationalId: '1234567890',
      }),
    ).rejects.toThrow(/^(?![\s\S]*1234567890)[\s\S]*$/)
  })

  // Only the 23505-on-contacts_national_id_uniq case was ever sanitised.
  // drizzle's DrizzleQueryError bakes every bound param — nationalId AND
  // phone — into its own `.message` regardless of which failure hit the
  // statement, so a connection drop, a check violation, or (as forced here)
  // a length violation would otherwise leak both values straight into
  // whatever logs the thrown error. This is not the duplicate-id path: it is
  // any other failure on the same upsert.
  it('sanitises every failure on the upsert, not just the duplicate-id case', async () => {
    const tooLongName = 'ا'.repeat(121) // exceeds varchar(120) -> Postgres 22001
    let caught: unknown
    try {
      await upsertContact(ctx.db, {
        phone: '09121234567', name: tooLongName, nationalId: '1234567891',
      })
      throw new Error('expected upsertContact to reject')
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(Error)
    const err = caught as Error & { cause?: unknown }

    // The message is the fixed Persian generic string, nothing appended.
    expect(err.message).toBe('ذخیره‌ی پرونده انجام نشد')
    // Neither value survives anywhere in the message, including the stack
    // trace's own `.toString()` behaviour that `.rejects.toThrow` checks.
    expect(err.message).not.toMatch(/[\s\S]*1234567891[\s\S]*/)
    expect(err.message).not.toMatch(/[\s\S]*09121234567[\s\S]*/)

    // The cause carries only the SQLSTATE and the constraint name — nothing
    // that could reconstruct the original query or its bound values.
    expect(err.cause).toEqual({ code: '22001', constraint: undefined })
    const causeJson = JSON.stringify(err.cause)
    expect(causeJson).not.toMatch(/1234567891/)
    expect(causeJson).not.toMatch(/09121234567/)
  })
})
