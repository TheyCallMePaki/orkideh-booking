/** The few line icons the flow draws itself — no icon library. All `currentColor`, all `aria-hidden`. */
const STROKE = {
  fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
} as const

/** «ماه قبل» sits on the right in RTL, so "previous" points right. */
export function ChevronPrev() {
  return (
    <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" {...STROKE}>
      <path d="M6 3l5 5-5 5" />
    </svg>
  )
}

export function ChevronNext() {
  return (
    <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" {...STROKE}>
      <path d="M10 3L5 8l5 5" />
    </svg>
  )
}

/** 16px line icons for the facts row on the field — duration, doctor. */
export function Clock() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...STROKE}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </svg>
  )
}

export function Person() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...STROKE}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  )
}

/** A plain tick — the chosen doctor, the booked ring. */
export function Tick({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" {...STROKE}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

/** The mark beside a refusal. */
export function Alert() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...STROKE}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 7.5v5M12 16.2h.01" />
    </svg>
  )
}

/** The SMS line on the confirmation. */
export function Message() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...STROKE}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}

/** «تلاش دوباره». */
export function Retry() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" {...STROKE}>
      <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  )
}
