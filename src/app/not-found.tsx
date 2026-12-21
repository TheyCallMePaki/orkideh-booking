import { Footer } from './(site)/Footer'
import { NotFoundBody } from './(site)/NotFoundBody'

/**
 * The root 404. Drawn by the root layout alone — the (site) layout is not
 * rendered around it — so it closes itself with the footer; the header is
 * drawn by `NotFoundBody`, inside its field. It reads NO database:
 * Next prerenders `/_not-found` at build time, when there is none, and this
 * is also the page a gated build serves for `/admin`, byte-identical to any
 * other unknown path. The footer therefore shows the brand line only.
 *
 * A `notFound()` thrown inside a (site) route (e.g. `/nobat/[slug]`) does
 * NOT reach this file — it is caught locally by
 * `src/app/(site)/not-found.tsx`, which shares `NotFoundBody` with this one.
 * See that file's docstring for why a local boundary is required.
 */
export default function NotFound() {
  return (
    <>
      <NotFoundBody />
      <Footer name="ارکیده" phone={null} instagram={null} address={null} />
    </>
  )
}
