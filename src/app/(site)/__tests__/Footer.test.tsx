import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Footer } from '../Footer'

const full = { name: 'ارکیده', phone: '021 8888 8888', instagram: 'orkideh.clinic', address: 'تهران، خیابان ولیعصر' }

describe('Footer', () => {
  it('renders the name, address, phone and Instagram', () => {
    render(<Footer {...full} />)
    expect(screen.getByText('ارکیده')).toBeInTheDocument()
    expect(screen.getByText(/تهران، خیابان ولیعصر/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '021 8888 8888' })).toHaveAttribute('href', 'tel:02188888888')
    expect(screen.getByRole('link', { name: '@orkideh.clinic' })).toHaveAttribute('href', 'https://instagram.com/orkideh.clinic')
  })

  it('omits every empty line and keeps the name', () => {
    render(<Footer name="ارکیده" phone={null} instagram={null} address={null} />)
    expect(screen.getByText('ارکیده')).toBeInTheDocument()
    expect(screen.queryByText(/نشانی/)).toBeNull()
    expect(screen.queryByText(/تلفن/)).toBeNull()
    expect(screen.queryByText(/اینستاگرام/)).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('keeps only digits and + in the tel: href', () => {
    render(<Footer {...full} phone="+98 (21) 8888-8888" />)
    expect(screen.getByRole('link', { name: '+98 (21) 8888-8888' })).toHaveAttribute('href', 'tel:+982188888888')
  })

  it('opens Instagram in a new tab without a referrer', () => {
    render(<Footer {...full} />)
    const ig = screen.getByRole('link', { name: '@orkideh.clinic' })
    expect(ig).toHaveAttribute('target', '_blank')
    expect(ig).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('wraps the phone and the handle in dir="ltr", and nothing Persian', () => {
    render(<Footer {...full} />)
    for (const el of document.querySelectorAll('[dir="ltr"]')) {
      expect(el.textContent).not.toMatch(/[؀-ۿ]/)
    }
    expect(document.body.textContent).not.toMatch(/[۰-۹٠-٩]/)
  })

  it('carries the clinic\'s own descriptor under the name', () => {
    render(<Footer {...full} />)
    expect(screen.getByText('مرکز تخصصی پوست، مو و لیزر')).toBeInTheDocument()
  })

  it('sets the contact lines as a definition list, and draws none when there are none', () => {
    const a = render(<Footer {...full} />)
    expect(document.querySelectorAll('footer dl dt')).toHaveLength(3)
    a.unmount()
    render(<Footer name="ارکیده" phone={null} instagram={null} address={null} />)
    expect(document.querySelector('footer dl')).toBeNull()
  })
})
