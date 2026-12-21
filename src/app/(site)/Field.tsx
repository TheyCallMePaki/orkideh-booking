import type { ReactNode } from 'react'

/**
 * The accent field every public page opens with: the header lives inside it, then the page's poster
 * (the service and its price, the confirmation, the 404). Full-bleed; the content keeps the 3xl
 * column. The drawing is docs/booking-directions.html, phone 2 and the second sheet.
 */
export function Field({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`w-full bg-accent text-on-accent ${className}`}>
      <div className="mx-auto w-full min-w-0 max-w-3xl px-5 pt-[18px] pb-[26px]">{children}</div>
    </div>
  )
}
