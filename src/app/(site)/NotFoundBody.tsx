import Link from 'next/link'
import { Field } from './Field'
import { Header } from './Header'
import { ChevronNext } from './nobat/icons'
import { BAND, BAND_ICON, BAND_ROW, LINK } from './nobat/styles'

/**
 * The `<main>` block shared by the root 404 (`src/app/not-found.tsx`, for any
 * unmatched path and for a gated `/admin`) and the (site) 404
 * (`src/app/(site)/not-found.tsx`, for a `notFound()` thrown inside a (site)
 * route such as `/nobat/[slug]`). Next 16 hands a `notFound()` thrown deep in
 * a `force-dynamic` tree to the client for a full AppRouter re-render; with
 * no boundary local to (site), that re-render kept the (site) layout's own
 * (DB-backed) Header/Footer AND appended the root not-found's — two of each
 * on screen. A local `(site)/not-found.tsx` fixes that: the (site) layout's
 * real Footer stays, and only this body (which draws the header inside its
 * field) swaps in.
 *
 * Drawn in the «درشت‌نویس» look: the 404 at poster scale on the field, «رزرو نوبت» as the band.
 */
export function NotFoundBody() {
  return (
    <main className="flex w-full min-w-0 flex-1 flex-col">
      <Field>
        <Header />
        <p aria-hidden="true" dir="ltr" className="mt-10 text-right text-[96px] font-bold leading-[0.95] tracking-[-0.04em]">404</p>
        <h1 className="mt-3.5 text-[26px] font-bold leading-[1.35]">صفحه‌ی مورد نظر یافت نشد</h1>
        <p className="mt-2 text-[15px] leading-[1.85] text-on-field">نشانی را بررسی کنید یا از طریق دکمه‌ی زیر نوبت بگیرید.</p>
      </Field>
      <Link href="/nobat" prefetch={false} className={BAND}>
        <span className={BAND_ROW}>
          رزرو نوبت
          <span className={BAND_ICON}><ChevronNext /></span>
        </span>
      </Link>
      <div className="mx-auto w-full min-w-0 max-w-3xl px-5 pt-2.5 pb-3.5">
        <Link href="/" prefetch={false} className={`mt-3.5 ${LINK}`}>بازگشت به صفحه‌ی اصلی</Link>
      </div>
    </main>
  )
}
