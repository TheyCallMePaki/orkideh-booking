import type { Instrumentation } from 'next'

/**
 * Every server error Next captures is written to «خطاها» (spec 4b §6): the route pattern, the
 * route type, the error's name and its digest, never its message. Node runtime only; the writer
 * is imported lazily so the edge build never sees the database driver.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { recordRequestError } = await import('./lib/error-log')
  await recordRequestError(err, context)
}
