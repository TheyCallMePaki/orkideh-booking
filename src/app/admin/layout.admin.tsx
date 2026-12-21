import type { ReactNode } from 'react'
import { getDb } from '@/db'
import { getAdmin } from '@/lib/admin-session'
import { formatInt } from '@/lib/format'
import { countErrorsSince } from '@/modules/booking/repo/error-log'
import { Mark } from '@/app/(site)/Mark'
import { logoutAction } from './logout/actions'
import { LOGOUT } from './login/copy'
import { AdminNav, type NavItem } from './AdminNav'
import { N } from './nav-styles'

const LINKS: NavItem[] = [
  { href: '/admin/services', label: 'سرویس‌ها' },
  { href: '/admin/staff', label: 'پرسنل' },
  { href: '/admin/hours', label: 'ساعات کاری' },
  { href: '/admin/concerns', label: 'لینک‌های ورودی' },
  { href: '/admin/clinic', label: 'اطلاعات کلینیک' },
  { href: '/admin/logins', label: 'ورودها' },
]

/** «خروج»'s mark: a door, and an arrow leaving it. */
function LogoutIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 21h4a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-4" />
      <path d="m8 17-5-5 5-5" />
      <path d="M3 12h12" />
    </svg>
  )
}

/**
 * The number beside «خطاها»: the last day's occurrences, formatted here so `AdminNav`'s bundle
 * needs no formatter; none when there were none. Read only after the session check.
 */
async function errorBadge(): Promise<string | undefined> {
  const n = await countErrorsSince(getDb(), new Date(Date.now() - 86_400_000))
  return n > 0 ? formatInt(n) : undefined
}

/**
 * Logged out, the layout is only its children: the login at /admin, or a 404 that must carry
 * nothing of the panel (spec 4b §4.1). It is not the check — a layout does not re-run on
 * navigation — so every page and action calls requireAdmin() itself.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await getAdmin()
  if (!admin) return <>{children}</>
  const items: NavItem[] = [...LINKS, { href: '/admin/errors', label: 'خطاها', badge: await errorBadge() }]
  return (
    <div dir="rtl" lang="fa" className="min-h-screen w-full bg-ground text-ink">
      <header className={N.bar}>
        <div className={N.inner}>
          <span className={N.brand}><Mark size={17} className="text-accent" />پنل ارکیده</span>
          <AdminNav items={items} />
          <form action={logoutAction} className={N.outForm}>
            <button type="submit" className={N.out}><LogoutIcon />{LOGOUT}</button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-4xl p-4 sm:p-6">{children}</main>
    </div>
  )
}
