import { notFound } from 'next/navigation'
import { getDb } from '@/db'
import { serviceBySlug } from '@/modules/booking/repo/services'
import { listAdvisories } from '@/modules/booking/repo/advisories'
import { getBusiness } from '@/modules/booking/repo/business'
import { toServiceCardData } from '@/app/(site)/nobat/ServiceCard'
import { isSlug } from '@/app/(site)/nobat/parse'
import { ServiceDetail } from '../ServiceDetail'

export const dynamic = 'force-dynamic'

/**
 * The public service page Spec A names. Unknown, malformed and archived
 * slugs all reach the same `notFound()` — one 404, one body. No uuid ever
 * appears in this URL, so there is nothing to parse and nothing to 500 on.
 */
export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!isSlug(slug)) notFound()

  const db = getDb()
  const service = await serviceBySlug(db, slug)
  if (!service) notFound()
  const [advisories, business] = await Promise.all([listAdvisories(db, service.id), getBusiness(db)])

  return (
    <main className="flex w-full min-w-0 flex-1 flex-col">
      <ServiceDetail
        service={toServiceCardData(service)}
        advisories={advisories.map((a) => a.text)}
        phone={business.phone}
      />
    </main>
  )
}
