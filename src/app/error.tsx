'use client'

import { useEffect } from 'react'
import { Field } from './(site)/Field'
import { Header } from './(site)/Header'
import { Retry } from './(site)/nobat/icons'
import { BAND, BAND_ICON, BAND_ROW } from './(site)/nobat/styles'

/**
 * What renders when a page throws — including the (site) layout failing to
 * reach the database. So: no footer (it needs the row), the header with no
 * booking button (the flow is what just failed), one line, one band.
 * `error.message` is never shown and never logged here: a driver error's
 * text carries the connection string. The digest is enough to find it.
 * «تلاش دوباره» calls `retry`, which refreshes the route first; `reset` only
 * clears the boundary and re-renders the same failed server payload, so after
 * a database blip it could never recover (Next 16.3, `error.md`).
 */
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error('[site] error boundary', { name: error.name, digest: error.digest })
  }, [error])

  return (
    <main className="flex w-full min-w-0 flex-1 flex-col">
      <Field>
        <Header />
        <h1 className="mt-12 text-[40px] font-bold leading-[1.2]">مشکلی پیش آمد</h1>
        <p className="mt-2 text-[15px] leading-[1.85] text-on-field">در حال حاضر امکان نمایش این صفحه وجود ندارد. لطفاً دوباره تلاش کنید.</p>
      </Field>
      <button type="button" onClick={() => retry()} className={BAND}>
        <span className={BAND_ROW}>
          تلاش دوباره
          <span className={BAND_ICON}><Retry /></span>
        </span>
      </button>
    </main>
  )
}
