import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { OtpInput } from '../OtpInput'

function field(props: Partial<Parameters<typeof OtpInput>[0]> = {}) {
  return render(
    <>
      <label htmlFor="code">کد پیامکی</label>
      <OtpInput id="code" value="" onChange={() => {}} invalid={false} {...props} />
    </>,
  )
}

describe('OtpInput', () => {
  it('is ONE input that the phone can autofill, not six', () => {
    field()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    const input = screen.getByLabelText('کد پیامکی')
    expect(input).toHaveAttribute('autocomplete', 'one-time-code')
    expect(input).toHaveAttribute('inputmode', 'numeric')
  })

  it('reports every change', () => {
    const onChange = vi.fn()
    field({ onChange })
    fireEvent.change(screen.getByLabelText('کد پیامکی'), { target: { value: '482' } })
    expect(onChange).toHaveBeenCalledWith('482')
  })

  it('draws the typed code in six cells, in Latin digits even from a Persian keyboard', () => {
    field({ value: '۴۸۲۱۹۳' })
    expect(document.body.textContent).toContain('482193')
    expect(document.body.textContent).not.toMatch(/[۰-۹]/)
  })

  it('marks the cells and the input when the code was refused', () => {
    field({ value: '482193', invalid: true })
    expect(screen.getByLabelText('کد پیامکی')).toHaveAttribute('aria-invalid', 'true')
    expect(document.querySelectorAll('.border-danger')).toHaveLength(6)
  })
})
