import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { JalaliMonth } from '../JalaliMonth'

// Free from the 21st (a Saturday) except the 27th (a Friday): Friday has nothing all month.
const days = Array.from({ length: 31 }, (_, i) => ({ day: { jy: 1405, jm: 6, jd: i + 1 }, free: i + 1 >= 21 && i + 1 !== 27 ? 5 : 0 }))
const base = {
  jy: 1405, jm: 6, days, selected: null, canPrev: false, canNext: true,
  onPrev: () => {}, onNext: () => {}, onSelect: () => {},
}
const dayLabels = () => screen.getAllByRole('gridcell').map((c) => c.querySelector('button')?.getAttribute('aria-label') ?? null)

describe('JalaliMonth — the week (the default)', () => {
  it('names the month in Latin digits and opens on the week of the first free day', () => {
    render(<JalaliMonth {...base} />)
    expect(screen.getByRole('heading', { name: /شهریور/ })).toHaveTextContent('شهریور 1405')
    expect(dayLabels()).toEqual(['21 شهریور', '22 شهریور', '23 شهریور', '24 شهریور', '25 شهریور', '26 شهریور'])
    expect(document.body.textContent).not.toMatch(/[۰-۹]/)
  })

  it('drops the weekday closed all month and names the days in full', () => {
    render(<JalaliMonth {...base} />)
    expect(screen.getByRole('button', { name: /^22 / })).toHaveTextContent('یکشنبه')
    expect(screen.queryByText('جمعه')).toBeNull()
  })

  it('shortens each day to its initial below 360px, where the full names touch', () => {
    render(<JalaliMonth {...base} />)
    const day = screen.getByRole('button', { name: /^22 / })
    expect(within(day).getByText('یکشنبه')).toHaveClass('max-[359px]:hidden')
    expect(within(day).getByText('ی')).toHaveClass('hidden', 'max-[359px]:inline')
  })

  it('writes the initial once when all seven days already show only initials', () => {
    const open = days.map((d) => ({ ...d, free: 5 }))
    render(<JalaliMonth {...base} days={open} />)
    // The week opens on the 1st, a Sunday.
    expect(within(screen.getByRole('button', { name: /^1 / })).getAllByText('ی')).toHaveLength(1)
  })

  it('reports a pick and marks the chosen day', () => {
    const onSelect = vi.fn()
    render(<JalaliMonth {...base} selected={{ jy: 1405, jm: 6, jd: 22 }} onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: /^22 / })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /^23 / }))
    expect(onSelect).toHaveBeenCalledWith({ jy: 1405, jm: 6, jd: 23 })
  })

  it('walks week by week and steps into the next month at the edge', () => {
    const onNext = vi.fn()
    render(<JalaliMonth {...base} onNext={onNext} />)
    fireEvent.click(screen.getByRole('button', { name: 'هفته‌ی بعد' }))
    expect(screen.getByRole('button', { name: /^28 / })).toBeInTheDocument()
    expect(onNext).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'هفته‌ی بعد' }))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('disables the week buttons at the edges of the bookable range', () => {
    render(<JalaliMonth {...base} canNext={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'هفته‌ی بعد' }))
    expect(screen.getByRole('button', { name: 'هفته‌ی بعد' })).toBeDisabled()
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'هفته‌ی قبل' }))
    expect(screen.getByRole('button', { name: 'هفته‌ی قبل' })).toBeDisabled()
  })
})

describe('JalaliMonth — the whole month', () => {
  it('opens on «نمایش کل ماه», Saturday first, the 1st under Sunday', () => {
    render(<JalaliMonth {...base} />)
    fireEvent.click(screen.getByRole('button', { name: 'نمایش کل ماه' }))
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'])
    const cells = screen.getAllByRole('gridcell')
    expect(cells[0]).toBeEmptyDOMElement()
    expect(cells[1]).toHaveTextContent('1')
  })

  it('disables days with no free slot and keeps the month buttons at the edges', () => {
    render(<JalaliMonth {...base} canNext={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'نمایش کل ماه' }))
    expect(screen.getByRole('button', { name: /^20 / })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^27 / })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'ماه قبل' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'ماه بعد' })).toBeDisabled()
  })

  it('draws the month buttons as icons with an accessible name and no visible text', () => {
    render(<JalaliMonth {...base} />)
    fireEvent.click(screen.getByRole('button', { name: 'نمایش کل ماه' }))
    const prev = screen.getByRole('button', { name: 'ماه قبل' })
    expect(prev.textContent).toBe('')
    expect(prev.querySelector('svg')).not.toBeNull()
  })

  it('goes back to the week on «نمایش یک هفته»', () => {
    render(<JalaliMonth {...base} selected={{ jy: 1405, jm: 6, jd: 22 }} />)
    fireEvent.click(screen.getByRole('button', { name: 'نمایش کل ماه' }))
    fireEvent.click(screen.getByRole('button', { name: 'نمایش یک هفته' }))
    expect(screen.queryAllByRole('columnheader')).toHaveLength(0)
    expect(screen.getByRole('button', { name: /^22 / })).toHaveAttribute('aria-pressed', 'true')
  })
})
