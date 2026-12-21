import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ErrorPage from '../error'

describe('the error page', () => {
  const error = Object.assign(new Error('connect ECONNREFUSED postgres://user:secret@db:5432/orkideh'), { digest: 'abc123' })

  it('speaks Persian and never shows the error message', () => {
    render(<ErrorPage error={error} retry={() => {}} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('مشکلی پیش آمد')
    expect(document.body.textContent).not.toMatch(/secret|ECONNREFUSED|postgres/)
    expect(document.body.textContent).not.toMatch(/[A-Za-z]/)
  })

  it('offers «تلاش دوباره», which calls retry (re-fetches; reset would re-render the same failed payload)', () => {
    const retry = vi.fn()
    render(<ErrorPage error={error} retry={retry} />)
    screen.getByRole('button', { name: 'تلاش دوباره' }).click()
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('offers «تلاش دوباره» as the deep band', () => {
    render(<ErrorPage error={error} retry={() => {}} />)
    expect(screen.getByRole('button', { name: 'تلاش دوباره' }).className).toMatch(/\bbg-accent-deep\b/)
  })

  it('draws the header without the booking button and no footer (no database)', () => {
    render(<ErrorPage error={error} retry={() => {}} />)
    expect(document.querySelector('header')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'رزرو نوبت' })).toBeNull()
    expect(document.querySelector('footer')).toBeNull()
  })
})
