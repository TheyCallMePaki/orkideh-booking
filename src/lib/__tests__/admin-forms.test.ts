import { describe, it, expect } from 'vitest'
import {
  UUID, bounded, requireUuid, expectedMessage, asActionState, FormError, UNEXPECTED_MESSAGE,
} from '../admin-forms'
import { RepoError } from '@/modules/booking/repo/pg-error'

function form(entries: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(entries)) fd.set(k, v)
  return fd
}

describe('UUID', () => {
  it('accepts a real v4 uuid', () => {
    expect(UUID.test('3fa85f64-5717-4562-b3fc-2c963f66afa6')).toBe(true)
  })

  it('accepts the nil uuid', () => {
    expect(UUID.test('00000000-0000-0000-0000-000000000000')).toBe(true)
  })

  it('rejects a non-uuid string', () => {
    expect(UUID.test('not-a-uuid')).toBe(false)
  })

  it('rejects an empty string', () => {
    expect(UUID.test('')).toBe(false)
  })

  it('rejects a uuid with a trailing character', () => {
    expect(UUID.test('3fa85f64-5717-4562-b3fc-2c963f66afa6x')).toBe(false)
  })
})

describe('requireUuid', () => {
  it('returns the trimmed id when well-formed', () => {
    expect(requireUuid(' 3fa85f64-5717-4562-b3fc-2c963f66afa6 ', 'پیدا نشد'))
      .toBe('3fa85f64-5717-4562-b3fc-2c963f66afa6')
  })

  it('throws a FormError carrying the caller message for a malformed id', () => {
    expect(() => requireUuid('not-a-uuid', 'خدمت پیدا نشد')).toThrow(FormError)
    expect(() => requireUuid('not-a-uuid', 'خدمت پیدا نشد')).toThrow('خدمت پیدا نشد')
  })

  it('treats null and undefined like a malformed id', () => {
    expect(() => requireUuid(null, 'پیدا نشد')).toThrow('پیدا نشد')
    expect(() => requireUuid(undefined, 'پیدا نشد')).toThrow('پیدا نشد')
  })
})

describe('bounded', () => {
  it('trims surrounding whitespace', () => {
    expect(bounded(form({ name: '  ویزیت  ' }), 'name', 120)).toBe('ویزیت')
  })

  it('rejects a blank value with a FormError', () => {
    expect(() => bounded(form({ name: '   ' }), 'name', 120)).toThrow(FormError)
    expect(() => bounded(form({ name: '   ' }), 'name', 120))
      .toThrow('این فیلد نمی‌تواند خالی باشد')
  })

  it('rejects a value longer than max', () => {
    const long = 'x'.repeat(121)
    expect(() => bounded(form({ name: long }), 'name', 120))
      .toThrow('متن طولانی‌تر از حد مجاز است')
  })

  it('returns the trimmed value when within bounds', () => {
    expect(bounded(form({ name: 'دکتر محمدی' }), 'name', 120)).toBe('دکتر محمدی')
  })
})

describe('expectedMessage', () => {
  it('passes a FormError message through', () => {
    expect(expectedMessage(new FormError('نام سرویس الزامیه'))).toBe('نام سرویس الزامیه')
  })

  it('passes a RepoError message through — the repo wrote it for a person to read', () => {
    expect(expectedMessage(new RepoError('خدمت پیدا نشد'))).toBe('خدمت پیدا نشد')
  })

  it('replaces a plain Error — a driver message with params must never reach the screen', () => {
    const msg = expectedMessage(
      new Error("Failed query: insert into contacts values ($1) params: 09121234567"),
    )
    expect(msg).toBe(UNEXPECTED_MESSAGE)
    expect(msg).not.toContain('Failed')
    expect(msg).not.toContain('params')
    expect(msg).not.toContain('0912')
  })

  it('replaces a non-Error throw', () => {
    expect(expectedMessage('boom')).toBe(UNEXPECTED_MESSAGE)
    expect(expectedMessage(undefined)).toBe(UNEXPECTED_MESSAGE)
  })

  it('uses Latin digits and Persian text in the fixed message', () => {
    expect(UNEXPECTED_MESSAGE).not.toMatch(/[۰-۹٠-٩]/)
    expect(UNEXPECTED_MESSAGE).toMatch(/[؀-ۿ]/)
  })
})

describe('asActionState', () => {
  it('returns { ok: true } when the handler resolves', async () => {
    await expect(asActionState(async () => {})).resolves.toEqual({ ok: true })
  })

  it('returns the FormError message as { error }', async () => {
    await expect(asActionState(async () => { throw new FormError('نام الزامیه') }))
      .resolves.toEqual({ error: 'نام الزامیه' })
  })

  it('returns the fixed message for anything else, and never the thrown text', async () => {
    const result = await asActionState(async () => {
      throw new Error('Failed query: select * from x params: secret')
    })
    expect(result).toEqual({ error: UNEXPECTED_MESSAGE })
  })
})
