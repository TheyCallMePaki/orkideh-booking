import { AdvisoryNote } from '@/app/(site)/nobat/AdvisoryNote'
import { ServicePoster } from '@/app/(site)/nobat/ServicePoster'
import type { ServiceCardData } from '@/app/(site)/nobat/ServiceCard'
import { BAND, BAND_ICON, BAND_ROW } from '@/app/(site)/nobat/styles'
import { ChevronNext } from '@/app/(site)/nobat/icons'
import { Field } from '../Field'
import { Header } from '../Header'

/**
 * One service, read before booking (docs/booking-directions.html, second sheet): the poster on the
 * accent field, one deep band «رزرو نوبت» into the flow with the service chosen, then the advisory
 * with the clinic's number. The header draws no second «رزرو نوبت» — the band is it.
 */
export function ServiceDetail({
  service,
  advisories,
  phone,
}: {
  service: ServiceCardData
  advisories: string[]
  phone: string | null
}) {
  return (
    <>
      <Field>
        <Header />
        <ServicePoster service={service} large />
      </Field>
      <a href={`/nobat/${service.slug}`} className={BAND}>
        <span className={BAND_ROW}>
          رزرو نوبت
          <span className={BAND_ICON}>
            <ChevronNext />
          </span>
        </span>
      </a>
      <div className="mx-auto w-full min-w-0 max-w-3xl px-5">
        <AdvisoryNote items={advisories} phone={phone} />
      </div>
    </>
  )
}
