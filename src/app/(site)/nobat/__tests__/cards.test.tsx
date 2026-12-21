import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ServiceRow, toServiceCardData } from '../ServiceCard'
import { ConcernLinks } from '../ConcernLinks'
import { AdvisoryNote } from '../AdvisoryNote'
import { ServicePoster } from '../ServicePoster'

const endolift = {
  slug: 'endolift', name: 'اندولیفت', priceToman: 12_000_000, priceBasis: 'per_session' as const,
  durationMinutes: 90,
}

describe('ServiceRow', () => {
  it('is one link carrying the name, the duration and the exact price', () => {
    render(<ServiceRow service={endolift} href="/nobat/endolift" />)
    const row = screen.getByRole('link')
    expect(row).toHaveAttribute('href', '/nobat/endolift')
    expect(row).toHaveTextContent('اندولیفت')
    expect(row).toHaveTextContent('90 دقیقه')
    expect(row).toHaveTextContent('12,000,000')
    expect(row).toHaveTextContent('تومان · هر جلسه')
  })

  it('says only «تومان» for a fixed price', () => {
    render(<ServiceRow service={{ ...endolift, priceBasis: 'fixed' }} href="/nobat/endolift" />)
    expect(screen.getByRole('link')).not.toHaveTextContent('هر جلسه')
  })

  it('never renders the not-for line on a public surface, even when the row has one', () => {
    const row = { ...endolift, notFor: 'بارداری، داروی خاص' }
    const data = toServiceCardData(row)
    expect(data).not.toHaveProperty('notFor')
    render(<ServiceRow service={data} href="/nobat/endolift" />)
    expect(screen.queryByText(/مناسب نیست/)).toBeNull()
    expect(screen.queryByText(/بارداری/)).toBeNull()
  })

  it('draws no card and no «انتخاب» button — the row is the link', () => {
    render(<ServiceRow service={endolift} href="/nobat/endolift" />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByText('انتخاب')).toBeNull()
    expect(screen.getByRole('link').className).not.toMatch(/rounded-card|bg-panel/)
  })

  it('toServiceCardData picks exactly the five fields off a full service row', () => {
    const row = {
      ...endolift,
      notFor: 'بارداری، داروی خاص',
      id: '11111111-1111-1111-1111-111111111111',
      archivedAt: null,
      bufferBeforeMinutes: 10,
    }
    expect(toServiceCardData(row)).toEqual(endolift)
  })
})

describe('ConcernLinks', () => {
  const links = [
    { id: 'a', title: 'افتادگی', ctaText: 'پوست صورتم افتادگی دارد', serviceSlug: 'endolift' },
    { id: 'b', title: 'واریس', ctaText: 'رگ‌های پایم برجسته شده است', serviceSlug: 'varis' },
  ]

  it('links each concern, in the patient\'s own words, to its service', () => {
    render(<ConcernLinks links={links} />)
    expect(screen.getByRole('navigation', { name: 'برای چه موضوعی مراجعه می‌کنید؟' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'پوست صورتم افتادگی دارد' })).toHaveAttribute('href', '/nobat/endolift')
    expect(screen.getByRole('link', { name: 'رگ‌های پایم برجسته شده است' })).toHaveAttribute('href', '/nobat/varis')
  })

  it('renders nothing — not an empty heading — with no concerns', () => {
    const { container } = render(<ConcernLinks links={[]} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('ServicePoster', () => {
  it('sets the name as the page heading, the exact price and the duration', () => {
    render(<ServicePoster service={{ ...endolift, priceBasis: 'fixed', priceToman: 500_000 }} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('اندولیفت')
    expect(document.body.textContent).toContain('500,000')
    expect(document.body.textContent).toContain('90 دقیقه')
    expect(screen.queryByText(/هر جلسه/)).toBeNull()
  })

  it('says a per-session price is per session, and that the count is set at the مشاوره', () => {
    render(<ServicePoster service={endolift} />)
    expect(screen.getByText('تومان · هر جلسه')).toBeInTheDocument()
    expect(screen.getByText('تعداد جلسات در مشاوره تعیین می‌شود')).toBeInTheDocument()
  })

  it('names the doctor once there is one', () => {
    const a = render(<ServicePoster service={endolift} />)
    expect(screen.queryByText('دکتر الف')).toBeNull()
    a.unmount()
    render(<ServicePoster service={endolift} doctor="دکتر الف" />)
    expect(screen.getByText('دکتر الف')).toBeInTheDocument()
  })

  it('uses Latin digits with thousands separators, never a float', () => {
    render(<ServicePoster service={{ ...endolift, priceToman: 1_234_567 }} />)
    expect(document.body.textContent).toContain('1,234,567')
    expect(document.body.textContent).not.toMatch(/[۰-۹]|\./)
  })
})

describe('AdvisoryNote', () => {
  it('renders the heading and the items as an ordered list', () => {
    render(<AdvisoryNote items={['بارداری', 'داروی خاص']} />)
    expect(screen.getByRole('heading', { name: /پیش از رزرو نوبت با کلینیک تماس بگیرید/ })).toBeInTheDocument()
    expect(document.querySelector('ol')).not.toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('بارداری')).toBeInTheDocument()
  })

  it('offers the clinic\'s number as a tel: line when it has one, and no line when it has none', () => {
    const a = render(<AdvisoryNote items={['بارداری']} phone="021 8888 8888" />)
    expect(screen.getByRole('link', { name: /تماس با کلینیک/ })).toHaveAttribute('href', 'tel:02188888888')
    a.unmount()
    render(<AdvisoryNote items={['بارداری']} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('renders nothing — not an empty heading — with zero items', () => {
    const { container } = render(<AdvisoryNote items={[]} phone="021 8888 8888" />)
    expect(container.innerHTML).toBe('')
  })
})
