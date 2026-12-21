/**
 * «در این موارد، پیش از رزرو نوبت با کلینیک تماس بگیرید:» — last on the page and quiet (his words:
 * "put it at the bottom and don't make it big"): a numbered hairline list at 14px
 * (docs/booking-directions.html, second sheet, service page). Where the page knows the clinic's
 * number, the line the list asks for is right under it: «تماس با کلینیک» as a `tel:` link. The
 * clinic writes every item; with none, nothing renders.
 */
export function AdvisoryNote({ items, phone = null }: { items: string[]; phone?: string | null }) {
  if (items.length === 0) return null
  const tel = phone ? phone.replace(/[^\d+]/g, '') : null
  return (
    <aside className="w-full min-w-0 pt-7 pb-[26px]">
      <h2 className="text-[15px] font-bold leading-[1.75] text-ink">در این موارد، پیش از رزرو نوبت با کلینیک تماس بگیرید:</h2>
      <ol className="mt-3 list-none border-b border-line p-0">
        {items.map((t, i) => (
          <li key={`${i}-${t}`} className="grid grid-cols-[26px_1fr] gap-1.5 border-t border-line py-3 text-sm leading-[1.8] text-ink">
            <span aria-hidden="true" dir="ltr" className="text-[17px] font-bold leading-[1.5] text-accent">
              {i + 1}
            </span>
            <span className="min-w-0">{t}</span>
          </li>
        ))}
      </ol>
      {tel && (
        <a
          href={`tel:${tel}`}
          className="mt-2.5 flex min-h-[52px] items-center justify-between text-[15px] text-accent outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span>تماس با کلینیک</span>
          <span dir="ltr" className="text-[19px] font-bold">{phone}</span>
        </a>
      )}
    </aside>
  )
}
