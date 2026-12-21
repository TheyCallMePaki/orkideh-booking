import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ServiceDetail } from '../ServiceDetail'

const laser = { slug: 'laser', name: 'لیزر', priceToman: 900_000, priceBasis: 'fixed' as const, durationMinutes: 30 }

describe('ServiceDetail', () => {
  it('shows the service, the advisory at the bottom, and a link into the flow', () => {
    render(<ServiceDetail service={laser} advisories={['بارداری']} phone={null} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('لیزر')
    expect(document.body.textContent).toContain('900,000')
    expect(screen.queryByText(/مناسب نیست/)).toBeNull()
    expect(screen.getByRole('link', { name: 'رزرو نوبت' })).toHaveAttribute('href', '/nobat/laser')
    const note = screen.getByText(/پیش از رزرو نوبت با کلینیک تماس بگیرید/)
    expect(note.compareDocumentPosition(screen.getByRole('link', { name: 'رزرو نوبت' })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it('is the poster, one «رزرو نوبت» band into the flow, then the advisory with the clinic\'s number', () => {
    render(<ServiceDetail service={laser} advisories={['بارداری']} phone="021 8888 8888" />)
    expect(document.querySelector('header')).not.toBeNull()
    const book = screen.getAllByRole('link', { name: 'رزرو نوبت' })
    expect(book).toHaveLength(1)
    expect(book[0]).toHaveAttribute('href', '/nobat/laser')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('لیزر')
    expect(screen.getByText('بارداری')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /تماس با کلینیک/ })).toHaveAttribute('href', 'tel:02188888888')
  })

  it('renders no advisory heading when the clinic has written none', () => {
    render(<ServiceDetail service={laser} advisories={[]} phone={null} />)
    expect(screen.queryByText(/پیش از رزرو نوبت/)).toBeNull()
  })

  it('lists each advisory as its own item under the formal heading', () => {
    render(<ServiceDetail service={laser} advisories={['بارداری', 'داروی خاص']} phone={null} />)
    const aside = document.querySelector('aside')!
    expect(aside).toHaveTextContent('در این موارد، پیش از رزرو نوبت با کلینیک تماس بگیرید:')
    expect(aside.querySelectorAll('li')).toHaveLength(2)
    expect(aside.textContent).not.toContain('·')
  })

  it('puts «رزرو نوبت» on its own full-width line', () => {
    render(<ServiceDetail service={laser} advisories={[]} phone={null} />)
    expect(screen.getByRole('link', { name: 'رزرو نوبت' }).className).toMatch(/\bw-full\b/)
  })
})
