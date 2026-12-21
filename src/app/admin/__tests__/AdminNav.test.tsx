import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const nav = vi.hoisted(() => ({ path: '/admin/hours' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }))

import { AdminNav } from '../AdminNav'

const ITEMS = [
  { href: '/admin/services', label: 'سرویس‌ها' },
  { href: '/admin/hours', label: 'ساعات کاری' },
  { href: '/admin/errors', label: 'خطاها', badge: '3' },
]

describe('AdminNav', () => {
  it('marks only the current page', () => {
    nav.path = '/admin/hours'
    render(<AdminNav items={ITEMS} />)
    expect(screen.getByRole('link', { name: 'ساعات کاری' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'سرویس‌ها' })).not.toHaveAttribute('aria-current')
  })

  it('marks a section from a page under it, never from a path that only starts the same', () => {
    nav.path = '/admin/services/new'
    const { unmount } = render(<AdminNav items={ITEMS} />)
    expect(screen.getByRole('link', { name: 'سرویس‌ها' })).toHaveAttribute('aria-current', 'page')
    unmount()
    nav.path = '/admin/services-old'
    render(<AdminNav items={ITEMS} />)
    expect(screen.getByRole('link', { name: 'سرویس‌ها' })).not.toHaveAttribute('aria-current')
  })

  it('reads the badge with its link', () => {
    render(<AdminNav items={ITEMS} />)
    expect(screen.getByRole('link', { name: 'خطاها 3' })).toHaveAttribute('href', '/admin/errors')
  })
})
