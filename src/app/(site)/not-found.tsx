import { NotFoundBody } from './NotFoundBody'

/**
 * Catches a `notFound()` thrown inside a (site) route (e.g.
 * `/nobat/[slug]` on an unknown or archived slug) locally, at the (site)
 * segment. `(site)/layout.tsx` already closes this with the real Footer
 * (business row from the database); `NotFoundBody` draws the header inside
 * its field.
 *
 * Without this file, the nearest boundary is the root `not-found.tsx`, two
 * layouts up. Next 16 hands that bubble-up to the client for a full
 * AppRouter re-render, and the client kept (site)'s own Header/Footer AND
 * appended the root not-found's — two headers, two footers on screen
 * (verified in the browser at `/nobat/never-existed`; curl's un-hydrated
 * HTML does not show it, since the initial response is a stub shell). A
 * local boundary here means only this body is swapped in, so exactly one
 * header (the body's) and one footer (the (site) layout's) render.
 */
export default function SiteNotFound() {
  return <NotFoundBody />
}
