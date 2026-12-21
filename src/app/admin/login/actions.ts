'use server'

import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { getDb } from '@/db'
import { getNotifier } from '@/modules/booking/notify'
import { asResult } from '@/lib/public-actions'
import { readLoginClient, setLoginCookies } from '@/lib/admin-session'
import { reportFailure } from '@/lib/error-log'
import { requestCodeWith, verifyCodeWith } from './handlers'

/**
 * The only two admin actions that answer without a session (require-admin.test.ts names them;
 * check:actions counts them). Both answer after the floor, whatever happened.
 */
export async function requestAdminCodeAction(input: { phone: string }) {
  return asResult(
    async () => requestCodeWith(getDb(), getNotifier(), input, await readLoginClient(), (task) => after(task), { report: reportFailure }),
    'actions/login',
  )
}

export async function verifyAdminCodeAction(input: { challengeId: string; code: string }) {
  const r = await asResult(
    async () => verifyCodeWith(getDb(), input, await readLoginClient(), setLoginCookies, { report: reportFailure }),
    'actions/login',
  )
  // Outside asResult: redirect() throws Next's own signal, which a catch-all would swallow.
  if (r.ok) redirect('/admin/services')
  return r
}
