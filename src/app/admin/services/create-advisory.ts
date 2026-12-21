import type { Db } from '@/modules/booking/types'
import { createAdvisory } from '@/modules/booking/repo/advisories'
import { asActionState, bounded, type ActionState } from '@/lib/admin-forms'
import { ADVISORY_TEXT_MAX } from '../limits'
import { requireServiceId } from './require-service'

/**
 * No `'use server'` here — see create-concern.ts for why. `services/actions.ts`
 * is the thin `'use server'` wrapper around this.
 *
 * Resolves to `{ ok }` or `{ error }` rather than throwing: the message has to
 * reach the form as a return value (see `asActionState`).
 */
export async function addAdvisoryAction(db: Db, fd: FormData): Promise<ActionState> {
  return asActionState(async () => {
    const text = bounded(fd, 'text', ADVISORY_TEXT_MAX)
    const serviceId = await requireServiceId(db, String(fd.get('serviceId') ?? ''))
    await createAdvisory(db, { serviceId, text })
  })
}
