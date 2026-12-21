import { unstable_isUnrecognizedActionError, unstable_rethrow } from 'next/navigation'
import { UNEXPECTED_MESSAGE } from '@/lib/messages'
import { reloadPage } from '@/lib/reload'
import type { Result } from '@/lib/public-actions'

/**
 * `asResult` catches on the server; a transport failure rejects on the client (no network, a CDN's
 * HTML 502, an action id a redeploy no longer knows). Under React 19 a rejected async transition is
 * rethrown during render, an error page that loses the typed phone and the live challenge; in a
 * plain handler it leaves the button disabled with nothing said (4b review I1). So every action is
 * awaited through this, and a rejection becomes the same generic line `asResult` would have sent.
 *
 * Next's own signals pass through: an action that calls `redirect()` rejects its promise with one
 * while Next navigates, and turning that into a line would flash it before the next page. A page
 * that outlived a deploy holds the old build's action ids, and the server refuses each of them, so
 * "try again" would never work: it reloads itself onto the new build (fix-wave review F1; the
 * booking draft brings a patient back to their step). The line still returns, in case it cannot.
 * Client-only; imports nothing that pulls the server into a bundle (client-imports.test.ts).
 */
export async function settle<T>(call: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await call()
  } catch (e) {
    unstable_rethrow(e)
    if (unstable_isUnrecognizedActionError(e)) reloadPage()
    return { ok: false, error: UNEXPECTED_MESSAGE }
  }
}
