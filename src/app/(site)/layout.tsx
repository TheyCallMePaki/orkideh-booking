import type { ReactNode } from 'react'
import { getDb } from '@/db'
import { getBusiness } from '@/modules/booking/repo/business'
import { Footer } from './Footer'

/**
 * The public site's shell: the page, then the footer. Each page draws its own header inside its
 * accent `Field` — in the «درشت‌نویس» look the header belongs to the field — so the layout only closes
 * the page. `force-dynamic` because the footer reads the business row on every request; without it
 * Next prerenders these pages at build time, when there is no database. The root 404 and error
 * pages are outside this group and draw their own shell (see src/app/not-found.tsx).
 */
export const dynamic = 'force-dynamic'

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const business = await getBusiness(getDb())
  return (
    <>
      {children}
      <Footer name={business.name} phone={business.phone} instagram={business.instagram} address={business.address} />
    </>
  )
}
