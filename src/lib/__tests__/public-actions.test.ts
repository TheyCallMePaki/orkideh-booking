import { describe, it, expect, vi, afterEach } from 'vitest'
import { asResult } from '../public-actions'
import { FormError, UNEXPECTED_MESSAGE } from '../admin-forms'
import { RepoError } from '@/modules/booking/repo/pg-error'

afterEach(() => { vi.restoreAllMocks() })

describe('asResult', () => {
  it('wraps a resolved value as ok', async () => {
    expect(await asResult(async () => 42)).toEqual({ ok: true, data: 42 })
  })

  it('returns a RepoError message as the error', async () => {
    const r = await asResult(async () => { throw new RepoError('چند لحظه صبر کن') })
    expect(r).toEqual({ ok: false, error: 'چند لحظه صبر کن' })
  })

  it('returns a FormError message as the error', async () => {
    const r = await asResult(async () => { throw new FormError('نشانی نامعتبره') })
    expect(r).toEqual({ ok: false, error: 'نشانی نامعتبره' })
  })

  // A driver error's message carries the query and every bound parameter —
  // a phone, a code. It must reach neither the client nor the log.
  it('turns any other error into the generic line and logs name and code only, never the message', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const secret = 'insert into otp_challenges (phone) values (+989121234567)'
    const driverError = Object.assign(new Error(secret), { code: '23505', constraint: 'some_key' })
    const r = await asResult(async () => { throw driverError })
    expect(r).toEqual({ ok: false, error: UNEXPECTED_MESSAGE })

    expect(spy).toHaveBeenCalledTimes(1)
    const logged = spy.mock.calls[0]
    // Exactly two arguments: the label and the narrow object. JSON.stringify
    // drops an Error's non-enumerable message, so a logged `e` would slip
    // past the string checks alone.
    expect(logged).toHaveLength(2)
    expect(JSON.stringify(logged)).not.toContain(secret)
    expect(JSON.stringify(logged)).not.toContain('989121234567')
    expect(logged[1]).toEqual({ name: 'Error', code: '23505', constraint: 'some_key' })
  })

  it('does not log a refusal at all', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await asResult(async () => { throw new RepoError('نه') })
    expect(spy).not.toHaveBeenCalled()
  })
})
