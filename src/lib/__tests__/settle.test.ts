import { describe, it, expect, vi, beforeEach } from 'vitest'
import { redirect } from 'next/navigation'
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error'
import { UNEXPECTED_MESSAGE } from '@/lib/messages'
import { settle } from '../settle'

const reload = vi.hoisted(() => ({ page: vi.fn() }))
vi.mock('@/lib/reload', () => ({ reloadPage: () => reload.page() }))
beforeEach(() => { reload.page.mockClear() })

describe('settle', () => {
  it('passes an answer through', async () => {
    expect(await settle(async () => ({ ok: true as const, data: 1 }))).toEqual({ ok: true, data: 1 })
    expect(await settle(async () => ({ ok: false as const, error: 'خطا' }))).toEqual({ ok: false, error: 'خطا' })
  })

  it('turns a call that rejects on the wire into the generic line, and does not reload', async () => {
    expect(await settle(async () => { throw new TypeError('Failed to fetch') })).toEqual({ ok: false, error: UNEXPECTED_MESSAGE })
    expect(reload.page).not.toHaveBeenCalled()
  })

  // Fix-wave review F1: after a redeploy a page still holding the old build's action ids gets this
  // on every call, so "try again" never works until the page reloads; it reloads itself.
  it('reloads the page when the server no longer knows the action, and still answers with the line', async () => {
    const stale = new UnrecognizedActionError('Server Action "abc" was not found on the server.')
    expect(await settle(async () => { throw stale })).toEqual({ ok: false, error: UNEXPECTED_MESSAGE })
    expect(reload.page).toHaveBeenCalledTimes(1)
  })

  it('lets Next\'s own redirect through', async () => {
    const signal = (() => { try { redirect('/admin/services') } catch (e) { return e } })()
    await expect(settle(async () => { throw signal })).rejects.toBe(signal)
    expect(reload.page).not.toHaveBeenCalled()
  })
})
