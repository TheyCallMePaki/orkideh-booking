import { notFound } from 'next/navigation'
import { getDb } from '@/db'
import { serviceBySlug } from '@/modules/booking/repo/services'
import { staffForService } from '@/modules/booking/repo/staff'
import { listAdvisories } from '@/modules/booking/repo/advisories'
import { getBusiness } from '@/modules/booking/repo/business'
import { availableDays } from '@/modules/booking/availability'
import { monthLength, utcToJalaliDay } from '@/modules/booking/lib/jalali'
import { toServiceCardData } from '../ServiceCard'
import { BookingFlow } from '../BookingFlow'
import { isSlug } from '../parse'

export const dynamic = 'force-dynamic'

/**
 * The deep link: step ۱ is already done. Unknown, malformed and archived
 * slugs all reach the same `notFound()` — one 404, one body. No uuid ever
 * appears in this URL, so there is nothing to parse and nothing to 500 on.
 *
 * With exactly one doctor the page also computes this month's availability
 * server-side, so the calendar is painted on first load with nothing to
 * fetch; with several, the month loads once a doctor is picked.
 */
export default async function NobatServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!isSlug(slug)) notFound()

  const db = getDb()
  const service = await serviceBySlug(db, slug)
  if (!service) notFound()

  const [doctors, advisories, business] = await Promise.all([
    staffForService(db, service.id),
    listAdvisories(db, service.id),
    getBusiness(db),
  ])
  const today = utcToJalaliDay(new Date(), business.timezone)
  const initialDays = doctors.length === 1
    ? await availableDays(db, {
        serviceId: service.id, staffId: doctors[0].id,
        from: { jy: today.jy, jm: today.jm, jd: 1 }, days: monthLength(today.jy, today.jm),
      })
    : []

  return (
    <main className="flex w-full min-w-0 flex-1 flex-col">
      <BookingFlow
        service={toServiceCardData(service)}
        doctors={doctors}
        advisories={advisories.map((a) => a.text)}
        today={today}
        maxHorizonDays={business.settings.maxHorizonDays}
        initialDays={initialDays}
      />
    </main>
  )
}
