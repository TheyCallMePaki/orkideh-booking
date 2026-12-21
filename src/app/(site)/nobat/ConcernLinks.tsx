import type { ConcernLink } from '@/modules/booking/repo/concerns'
import { ChevronNext } from './icons'

/**
 * The concern lines, on the accent field under step ۱'s title (docs/booking-directions.html, second
 * sheet): one line in the patient's own words, a link into the flow with the service already chosen
 * (ideas #2 and #10). Slugs, never ids. Each row is a full-width 54px tap target; hairlines between.
 */
export function ConcernLinks({ links }: { links: ConcernLink[] }) {
  if (links.length === 0) return null
  return (
    <nav aria-labelledby="concerns-title" className="mt-7">
      <h2 id="concerns-title" className="pb-2 text-[13px] font-bold text-on-field">
        برای چه موضوعی مراجعه می‌کنید؟
      </h2>
      <ul className="m-0 list-none p-0">
        {links.map((c) => (
          <li key={c.id} className="min-w-0">
            <a
              href={`/nobat/${c.serviceSlug}`}
              className="flex min-h-[54px] min-w-0 items-center justify-between gap-3 border-t border-on-accent/22 py-2 text-[17px] font-medium text-on-accent outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-accent"
            >
              <span className="min-w-0">{c.ctaText}</span>
              <span className="text-on-field">
                <ChevronNext />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
