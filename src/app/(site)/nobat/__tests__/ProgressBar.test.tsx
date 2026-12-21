import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ProgressBar, progressPercent } from '../ProgressBar'
import { STEPS } from '../steps'

describe('progressPercent', () => {
  it('is a quarter, a half, three quarters, then full', () => {
    expect([0, 1, 2, 3].map((c) => progressPercent(c, 3))).toEqual([25, 50, 75, 100])
  })
  it('clamps: never empty, never past full', () => {
    expect(progressPercent(-1, 3)).toBe(25)
    expect(progressPercent(9, 3)).toBe(100)
  })
})

describe('ProgressBar', () => {
  it('renders one marker per step, derived from the array, not hardcoded', () => {
    const three = render(<ProgressBar steps={STEPS} current={1} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(STEPS.length)
    three.unmount()
    render(<ProgressBar steps={[...STEPS, 'پرداخت']} current={1} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(STEPS.length + 1)
  })

  it('marks exactly one step current, by label', () => {
    render(<ProgressBar steps={STEPS} current={1} />)
    const current = document.querySelectorAll('[aria-current="step"]')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('زمان')
  })

  it('exposes the percentage on the progressbar and prints it once, Latin', () => {
    for (const [current, pct] of [[0, 25], [1, 50], [2, 75], [3, 100]] as const) {
      const { unmount } = render(<ProgressBar steps={STEPS} current={current} />)
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(pct))
      expect(screen.getAllByText(`${pct}%`)).toHaveLength(1)
      expect(screen.getByTestId('progress-fill').style.width).toBe(`${pct}%`)
      expect(document.body.textContent).not.toMatch(/[۰-۹٠-٩]/)
      unmount()
    }
  })

  it('lets you go back to a completed step and not forward to a future one', () => {
    const onBack = vi.fn()
    render(<ProgressBar steps={STEPS} current={1} onBack={onBack} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveAccessibleName('خدمت')
    buttons[0].click()
    expect(onBack).toHaveBeenCalledWith(0)
    expect(screen.queryByRole('button', { name: 'تأیید شماره' })).toBeNull()
  })

  it('has no buttons without an onBack, and none once booked', () => {
    const a = render(<ProgressBar steps={STEPS} current={2} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    a.unmount()
    render(<ProgressBar steps={STEPS} current={STEPS.length} onBack={vi.fn()} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(document.querySelector('[aria-current="step"]')).toBeNull()
  })

  it('labels every step in the visible row', () => {
    render(<ProgressBar steps={STEPS} current={0} />)
    for (const label of STEPS) expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('keeps the step buttons out of the progressbar — a progressbar\'s children are presentational', () => {
    render(<ProgressBar steps={STEPS} current={1} onBack={vi.fn()} />)
    expect(within(screen.getByRole('progressbar')).queryAllByRole('button')).toHaveLength(0)
    const steps = screen.getByRole('navigation', { name: 'مراحل نوبت‌گیری' })
    expect(within(steps).getAllByRole('button')).toHaveLength(1)
    expect(within(steps).getAllByRole('listitem')).toHaveLength(STEPS.length)
  })
})
