import type { Db } from '@/modules/booking/types'
import { createConcern } from '@/modules/booking/repo/concerns'
import { asActionState, bounded, type ActionState } from '@/lib/admin-forms'
import { CONCERN_CTA_MAX, CONCERN_TITLE_MAX } from '../limits'
import { requireServiceId } from '../services/require-service'

/**
 * Takes `db` explicitly so the test can hand it a PGlite instance.
 *
 * No `'use server'` here: every export of a `'use server'` module becomes a
 * server action whose arguments cross the network boundary, and a `Db`
 * handle is not serializable. This is the testable core; `../concerns/actions.ts`
 * is the thin `'use server'` wrapper around it.
 *
 * Resolves to `{ ok }` or `{ error }` rather than throwing: the message has to
 * reach the form as a return value (see `asActionState`).
 */
export async function addConcernAction(db: Db, fd: FormData): Promise<ActionState> {
  return asActionState(async () => {
    const title = bounded(fd, 'title', CONCERN_TITLE_MAX)
    const ctaText = bounded(fd, 'ctaText', CONCERN_CTA_MAX)
    const serviceId = await requireServiceId(db, String(fd.get('serviceId') ?? ''))
    await createConcern(db, { title, ctaText, serviceId })
  })
}
