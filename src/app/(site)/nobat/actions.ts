'use server'

import { getDb } from '@/db'
import { getNotifier } from '@/modules/booking/notify'
import { asResult } from '@/lib/public-actions'
import { reportFailure } from '@/lib/error-log'
import { bookWith, loadDaysWith, loadSlotsWith, sendCodeWith, serviceExistsWith } from './handlers'

/**
 * The public flow's server actions. Each one injects the database and the
 * notifier and hands off to `handlers.ts`, where the parsing and the tests
 * are. Nothing here throws to the client: `asResult` turns a refusal into
 * `{ ok: false, error }` and anything else into the generic line.
 *
 * There are no sessions and nothing here is authenticated, so there is no
 * `Cache-Control: private, no-store` to set — a server action is a POST and
 * is never cached by anything.
 */

export async function loadDays(input: { slug: string; staffId: string; from: string; days: number }) {
  return asResult(() => loadDaysWith(getDb(), input))
}

export async function loadSlots(input: { slug: string; staffId: string; day: string }) {
  return asResult(() => loadSlotsWith(getDb(), input))
}

export async function sendCode(input: { phone: string }) {
  return asResult(() => sendCodeWith(getDb(), getNotifier(), input, new Date(), reportFailure))
}

export async function book(input: {
  slug: string; staffId: string; day: string; startMinutes: number
  challengeId: string; code: string; name?: string
}) {
  return asResult(() => bookWith(getDb(), getNotifier(), input))
}

export async function serviceExists(slug: string) {
  return asResult(() => serviceExistsWith(getDb(), slug))
}
