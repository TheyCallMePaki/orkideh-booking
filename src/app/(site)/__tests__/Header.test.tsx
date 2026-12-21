import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Header } from '../Header'
import { Field } from '../Field'

describe('Header', () => {
  it('links the mark and the wordmark to the home page', () => {
    render(<Header />)
    const home = screen.getByRole('link', { name: /ارکیده/ })
    expect(home).toHaveAttribute('href', '/')
    expect(home.querySelector('svg')).not.toBeNull()
  })

  it('draws «رزرو نوبت» only when the page asks — pages with a booking band do not (Iliya, 2026-09-24)', () => {
    const plain = render(<Header />)
    expect(screen.queryByRole('link', { name: 'رزرو نوبت' })).toBeNull()
    plain.unmount()
    render(<Header cta />)
    expect(screen.getByRole('link', { name: 'رزرو نوبت' })).toHaveAttribute('href', '/nobat')
  })

  it('puts the page\'s own control where the button would be', () => {
    render(<Header cta trailing={<button type="button">انصراف</button>} />)
    expect(screen.getByRole('button', { name: 'انصراف' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'رزرو نوبت' })).toBeNull()
  })

  it('renders no Persian digit', () => {
    render(<Header cta />)
    expect(document.body.textContent).not.toMatch(/[۰-۹٠-٩]/)
  })
})

describe('Field', () => {
  it('is a full-width accent band with its content held to the page column', () => {
    const { container } = render(<Field><p>متن</p></Field>)
    const band = container.firstElementChild!
    expect(band.className).toMatch(/\bbg-accent\b/)
    expect(band.className).toMatch(/\bw-full\b/)
    expect(band.firstElementChild!.className).toMatch(/\bmax-w-3xl\b/)
    expect(screen.getByText('متن')).toBeInTheDocument()
  })
})
