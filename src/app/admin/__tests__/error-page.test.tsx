import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import AdminError from '../error.admin'

describe('the admin error page', () => {
  it('retries with retry, which re-fetches; reset would re-render the same failed payload', () => {
    const retry = vi.fn()
    render(<AdminError error={Object.assign(new Error('x'), { digest: 'd1' })} retry={retry} />)
    screen.getByRole('button').click()
    expect(retry).toHaveBeenCalledTimes(1)
  })
})
