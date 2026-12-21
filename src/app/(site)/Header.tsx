import type { ReactNode } from 'react'
import Link from 'next/link'
import { Mark } from './Mark'
import { FIELD_CTA } from './nobat/styles'

/**
 * The brand row, drawn inside the accent `Field` on every public page: the white lotus and «ارکیده»
 * on the right; on the left either the page's own control (`trailing` — «انصراف» inside the booking
 * flow) or, where a page asks for it with `cta`, «رزرو نوبت». Pages that carry a booking band
 * (the service page, the 404) do not ask: one «رزرو نوبت» per screen (Iliya, 2026-09-24).
 *
 * No hooks, so the client error page and the server pages render the same component.
 * `prefetch={false}`: no prefetch traffic on a paid-per-megabyte network.
 */
export function Header({ cta = false, trailing }: { cta?: boolean; trailing?: ReactNode }) {
  return (
    <header className="flex min-h-11 w-full min-w-0 items-center justify-between gap-4">
      <Link
        href="/"
        prefetch={false}
        className="flex min-w-0 items-center gap-2 rounded-card text-on-accent outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-accent"
      >
        <Mark size={20} />
        <span className="text-lg font-bold">ارکیده</span>
      </Link>
      {trailing ?? (cta && (
        <Link href="/nobat" prefetch={false} className={FIELD_CTA}>
          رزرو نوبت
        </Link>
      ))}
    </header>
  )
}
