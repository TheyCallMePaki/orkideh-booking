import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getAdmin } from '@/lib/admin-session'
import { LoginForm } from './login/LoginForm'
import { requestAdminCodeAction, verifyAdminCodeAction } from './login/actions'
import { LOGIN_TITLE } from './login/copy'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: LOGIN_TITLE, robots: { index: false, follow: false } }

/** Logged out, /admin is the login (spec 4b §2); logged in, it goes to the services screen. */
export default async function AdminHome() {
  if (await getAdmin()) redirect('/admin/services')
  return <LoginForm requestCode={requestAdminCodeAction} verifyCode={verifyAdminCodeAction} />
}
