import { Mark } from './Mark'

/**
 * The clinic's contact lines on the panel colour, hairlines between them, no box
 * (docs/booking-directions.html, second sheet). The name, the clinic's own descriptor, then a
 * `<dl>` of address / phone / Instagram — each line omitted when empty, the `<dl>` omitted when all
 * are. Pure: the layout (and the root 404, with nulls) passes the row in. The `tel:` href is the
 * phone stripped to digits and `+`; the display keeps the clinic's spacing. Each link is 44px tall.
 */
export function Footer({
  name,
  phone,
  instagram,
  address,
}: {
  name: string
  phone: string | null
  instagram: string | null
  address: string | null
}) {
  const tel = phone ? phone.replace(/[^\d+]/g, '') : null
  const row = 'flex min-h-11 items-center border-t border-line'
  const link =
    'inline-flex min-h-11 items-center text-accent underline decoration-link-line underline-offset-[5px] outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'
  return (
    <footer className="mt-auto w-full border-t border-line bg-panel">
      <div className="mx-auto w-full min-w-0 max-w-3xl px-5 pt-[26px] pb-8">
        <p className="flex items-center gap-2 text-xl font-bold text-ink">
          <span className="text-accent"><Mark size={19} /></span>
          {name}
        </p>
        <p className="mt-0.5 text-[13px] text-soft">مرکز تخصصی پوست، مو و لیزر</p>
        {(address || tel || instagram) && (
          <dl className="mt-[18px] grid grid-cols-[auto_1fr]">
            {address && (
              <>
                <dt className={`${row} pe-[22px] text-[13px] text-soft`}>نشانی</dt>
                <dd className={`${row} text-[15px] text-ink`}>{address}</dd>
              </>
            )}
            {tel && (
              <>
                <dt className={`${row} pe-[22px] text-[13px] text-soft`}>تلفن</dt>
                <dd className={`${row} text-[15px]`}>
                  <a href={`tel:${tel}`} dir="ltr" className={link}>{phone}</a>
                </dd>
              </>
            )}
            {instagram && (
              <>
                <dt className={`${row} pe-[22px] text-[13px] text-soft`}>اینستاگرام</dt>
                <dd className={`${row} text-[15px]`}>
                  <a href={`https://instagram.com/${instagram}`} target="_blank" rel="noopener noreferrer" dir="ltr" className={link}>
                    @{instagram}
                  </a>
                </dd>
              </>
            )}
          </dl>
        )}
      </div>
    </footer>
  )
}
