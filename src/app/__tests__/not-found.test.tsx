import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import NotFound from '../not-found'

describe('the 404 page', () => {
  it('speaks Persian, carries the shell, and offers the two ways out', () => {
    render(<NotFound />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('صفحه‌ی مورد نظر یافت نشد')
    // One «رزرو نوبت»: the page's own. The header draws none where the page has one (Iliya, 2026-09-24).
    const book = screen.getAllByRole('link', { name: 'رزرو نوبت' })
    expect(book).toHaveLength(1)
    for (const l of book) expect(l).toHaveAttribute('href', '/nobat')
    expect(screen.getByText('404')).toBeInTheDocument()
    expect(book[0].className).toMatch(/\bbg-accent-deep\b/)
    expect(screen.getByRole('link', { name: 'بازگشت به صفحه‌ی اصلی' })).toHaveAttribute('href', '/')
    expect(document.querySelector('header')).not.toBeNull()
    expect(document.querySelector('footer')).not.toBeNull()
  })

  it('shows no Latin letters and no Persian digits', () => {
    render(<NotFound />)
    expect(document.body.textContent).not.toMatch(/[A-Za-z]/)
    expect(document.body.textContent).not.toMatch(/[۰-۹٠-٩]/)
  })

  it('reads no database — it is prerendered and it is what a gated build serves for /admin', () => {
    const src = readFileSync('src/app/not-found.tsx', 'utf8')
    expect(src).not.toMatch(/@\/db|\/repo\/|getBusiness/)
  })
})
