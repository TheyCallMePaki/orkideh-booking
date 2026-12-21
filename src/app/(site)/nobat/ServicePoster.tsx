import { formatInt } from '@/lib/format'
import type { ServiceCardData } from './ServiceCard'
import { Clock, Person } from './icons'

/**
 * The service at poster scale on the accent field (docs/booking-directions.html, phone 2): the name,
 * the exact price at up to 58px, then the facts — duration, and the doctor once one is known.
 * Shared by the service page (`large`) and steps ۲–۳. A per-session price says so beside «تومان»
 * and adds the one line that turns the clinic's most-asked phone question into a مشاوره booking;
 * nothing multiplies and nothing is promised (#6). The price scales down with the viewport so
 * 12,000,000 fits a 320px phone.
 */
export function ServicePoster({
  service,
  doctor = null,
  large = false,
}: {
  service: ServiceCardData
  doctor?: string | null
  large?: boolean
}) {
  const perSession = service.priceBasis === 'per_session'
  return (
    <div className="mt-[30px]">
      <h1 className={`${large ? 'text-[36px]' : 'text-[30px]'} font-bold leading-[1.2]`}>{service.name}</h1>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
        <span dir="ltr" className="text-[clamp(44px,15.5vw,58px)] font-bold leading-none tracking-[-0.035em] text-on-field">
          {formatInt(service.priceToman)}
        </span>
        <span className="text-[17px] text-on-field">{perSession ? 'تومان · هر جلسه' : 'تومان'}</span>
      </p>
      {perSession && <p className="mt-1 text-sm text-on-field">تعداد جلسات در مشاوره تعیین می‌شود</p>}
      <p className="mt-3.5 flex flex-wrap gap-x-[18px] gap-y-1 text-[15px] text-on-field">
        <span className="flex items-center gap-1.5">
          <Clock />
          <span dir="ltr">{service.durationMinutes}</span> دقیقه
        </span>
        {doctor && (
          <span className="flex items-center gap-1.5">
            <Person />
            {doctor}
          </span>
        )}
      </p>
    </div>
  )
}
