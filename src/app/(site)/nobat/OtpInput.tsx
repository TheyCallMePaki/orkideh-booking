'use client'

import { useState, type Ref } from 'react'
import { toLatinDigits } from '@/modules/booking/lib/digits'

/**
 * The SMS code as six large digits on six drawn underlines (docs/booking-directions.html, second
 * sheet, step 3) — but ONE input underneath, so the phone's one-time-code autofill, paste and its
 * own keyboard still work. The input's own text is transparent; the cells repeat what it holds, in
 * Latin digits (a Persian keyboard types ۴۸۲…). The underlines turn accent while it has focus and
 * danger once the code was refused.
 */
export function OtpInput({
  id,
  ref,
  value,
  onChange,
  invalid,
}: {
  id: string
  ref?: Ref<HTMLInputElement>
  value: string
  onChange: (value: string) => void
  invalid: boolean
}) {
  const [focused, setFocused] = useState(false)
  const digits = toLatinDigits(value).replace(/\s/g, '').slice(0, 6).padEnd(6, ' ').split('')
  const edge = invalid ? 'border-danger' : focused ? 'border-accent' : 'border-line-strong'
  return (
    <div className="relative mt-1.5 h-[66px] w-full" dir="ltr">
      <input
        id={id}
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        required
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
      />
      <div aria-hidden="true" className="grid h-full grid-cols-6 gap-2.5">
        {digits.map((d, i) => (
          <span key={i} className={`grid place-items-center border-b-2 text-[34px] font-medium text-ink ${edge}`}>
            {d.trim()}
          </span>
        ))}
      </div>
    </div>
  )
}
