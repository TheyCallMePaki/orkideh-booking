import { formatInt } from '@/lib/format'
import { ChevronNext } from './icons'

export type ServiceCardData = {
  slug: string
  name: string
  priceToman: number
  priceBasis: 'fixed' | 'per_session'
  durationMinutes: number
}

/**
 * The five fields the card needs, picked off a service row so nothing else
 * crosses to a client component. `notFor` stays in the admin panel and the
 * column; no public surface renders it (Iliya, 2026-09-18).
 */
export function toServiceCardData(s: ServiceCardData): ServiceCardData {
  const { slug, name, priceToman, priceBasis, durationMinutes } = s
  return { slug, name, priceToman, priceBasis, durationMinutes }
}

/**
 * One service in step ۱'s price list (docs/booking-directions.html, second sheet, step 1): the
 * name and duration on the right, the exact price at 28px beside them, a chevron — the whole row
 * is the link. No card and no «انتخاب» button; a hairline between rows. The file keeps its old
 * name because the type and the helper above are imported from it everywhere.
 */
export function ServiceRow({ service, href }: { service: ServiceCardData; href: string }) {
  return (
    <a
      href={href}
      className="group grid min-h-[92px] grid-cols-[1fr_auto_20px] items-center gap-3.5 border-t border-line py-3.5 text-ink outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span className="min-w-0">
        <span className="block text-[22px] font-bold leading-[1.3] group-hover:text-accent">{service.name}</span>
        <span className="text-[13px] text-soft">
          <span dir="ltr">{service.durationMinutes}</span> دقیقه
        </span>
      </span>
      <span className="text-left">
        <span dir="ltr" className="block text-[28px] font-bold leading-[1.15] tracking-[-0.025em]">
          {formatInt(service.priceToman)}
        </span>
        <span className="text-xs text-soft">{service.priceBasis === 'per_session' ? 'تومان · هر جلسه' : 'تومان'}</span>
      </span>
      <span className="text-accent">
        <ChevronNext />
      </span>
    </a>
  )
}
