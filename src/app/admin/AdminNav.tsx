'use client'

import { usePathname } from 'next/navigation'
import { N } from './nav-styles'

/** `badge` arrives formatted (Latin digits) from the server, so this bundle needs no formatter. */
export type NavItem = { href: string; label: string; badge?: string }

/** The panel's links; the page you are on, or a page under it, carries aria-current and the tab. */
export function AdminNav({ items }: { items: NavItem[] }) {
  const path = usePathname()
  return (
    <nav aria-label="پنل" className={N.links}>
      {items.map(({ href, label, badge }) => {
        const current = path === href || path.startsWith(`${href}/`)
        return (
          <a key={href} href={href} aria-current={current ? 'page' : undefined} className={current ? N.current : N.link}>
            {label}
            {badge ? <>{' '}<span dir="ltr" className={N.badge}>{badge}</span></> : null}
          </a>
        )
      })}
    </nav>
  )
}
