'use client'

import type { ReactNode } from 'react'

/**
 * How far through: 25 / 50 / 75 on the three steps and 100 once booked
 * (`current === total`). Never 0 — an empty bar reads as broken — and never
 * full before the booking exists.
 */
export function progressPercent(current: number, total: number): number {
  const step = Math.min(Math.max(current, 0), total)
  return Math.round(((step + 1) / (total + 1)) * 100)
}

const STROKE = {
  fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
} as const

/** One 14px icon per step, by index — the tag, the calendar, the phone. Drawn here; no icon library. */
const ICONS: ReactNode[] = [
  <svg key="tag" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" {...STROKE}>
    <path d="M2 2h5.5L14 8.5 8.5 14 2 7.5V2z" />
    <path d="M5.5 5.5h.01" />
  </svg>,
  <svg key="calendar" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" {...STROKE}>
    <rect x="2" y="3.5" width="12" height="10.5" rx="1.5" />
    <path d="M2 7h12M5.5 2v3M10.5 2v3" />
  </svg>,
  <svg key="phone" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" {...STROKE}>
    <rect x="4" y="1.5" width="8" height="13" rx="1.5" />
    <path d="M7 12h2" />
  </svg>,
]

/** A done step's mark. */
const CHECK = (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...STROKE}>
    <path d="M3 8.5l3 3 7-7" />
  </svg>
)

/**
 * The progress row on the accent field (docs/booking-directions.html, phone 2): each step as its icon
 * and its label — a check once done — the percentage large at the end, and a 3px track under both
 * that fills right → left, the reading direction. Done steps are buttons (you may go back), the
 * current one carries `aria-current="step"`, future ones are plain text. The steps are a navigation
 * and the track is the progressbar, apart: a progressbar's children are presentational, so buttons
 * inside one would vanish for a screen reader. Latin digits.
 */
export function ProgressBar({
  steps,
  current,
  onBack,
}: {
  steps: readonly string[]
  current: number
  onBack?: (index: number) => void
}) {
  const total = steps.length
  const booked = current >= total
  const percent = progressPercent(current, total)

  return (
    <div className="mt-[22px] w-full min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <nav aria-label="مراحل نوبت‌گیری" className="min-w-0">
          <ol className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1 p-0 text-[13px]">
            {steps.map((label, i) => {
              const done = booked || i < current
              const isCurrent = !booked && i === current
              const tone = done || isCurrent ? 'font-bold text-on-accent' : 'text-on-field'
              const body = (
                <>
                  {done ? CHECK : (ICONS[i] ?? null)}
                  <span>{label}</span>
                </>
              )
              return (
                <li key={label} aria-current={isCurrent ? 'step' : undefined} className="min-w-0">
                  {done && !booked && onBack ? (
                    <button
                      type="button"
                      onClick={() => onBack(i)}
                      className={`relative flex items-center gap-1 rounded-card outline-offset-2 before:absolute before:-inset-3 before:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-accent ${tone}`}
                    >
                      {body}
                    </button>
                  ) : (
                    <span className={`flex items-center gap-1 ${tone}`}>{body}</span>
                  )}
                </li>
              )
            })}
          </ol>
        </nav>
        <span aria-hidden="true" className="shrink-0 text-[22px] font-bold" dir="ltr">
          {percent}%
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label="پیشرفت نوبت‌گیری"
        className="mt-2.5 h-[3px] w-full bg-on-accent/22"
        dir="rtl"
      >
        <div
          data-testid="progress-fill"
          className="h-full bg-on-accent transition-[width] duration-200 ease-out motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}
