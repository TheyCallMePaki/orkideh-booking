import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { DRAFT_KEY } from '../draft'

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }) }))
const serviceExists = vi.fn()
vi.mock('../actions', () => ({ serviceExists: (...a: unknown[]) => serviceExists(...a) }))

import { DraftRestorer } from '../DraftRestorer'

const draft = (over: Record<string, unknown> = {}) => JSON.stringify({
  v: 1, serviceSlug: 'endolift', staffId: null, dateJalali: null, startMinutes: null, step: 2, savedAt: Date.now(), ...over,
})

beforeEach(() => { localStorage.clear(); replace.mockReset(); serviceExists.mockReset() })

describe('DraftRestorer', () => {
  it('does nothing without a draft', async () => {
    render(<DraftRestorer />)
    await new Promise((r) => setTimeout(r, 0))
    expect(serviceExists).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })

  it('sends a fresh draft back to its service', async () => {
    localStorage.setItem(DRAFT_KEY, draft())
    serviceExists.mockResolvedValue({ ok: true, data: true })
    render(<DraftRestorer />)
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/nobat/endolift'))
  })

  it('discards a draft whose service is no longer offered', async () => {
    localStorage.setItem(DRAFT_KEY, draft())
    serviceExists.mockResolvedValue({ ok: true, data: false })
    render(<DraftRestorer />)
    await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).toBeNull())
    expect(replace).not.toHaveBeenCalled()
  })

  it('discards a stale draft without asking the server', async () => {
    localStorage.setItem(DRAFT_KEY, draft({ savedAt: Date.now() - 25 * 60 * 60 * 1000 }))
    render(<DraftRestorer />)
    await waitFor(() => expect(localStorage.getItem(DRAFT_KEY)).toBeNull())
    expect(serviceExists).not.toHaveBeenCalled()
  })
})
