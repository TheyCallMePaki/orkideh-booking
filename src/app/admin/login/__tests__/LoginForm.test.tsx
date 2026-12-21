import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { redirect } from 'next/navigation'
import { UNEXPECTED_MESSAGE } from '@/lib/messages'
import { LoginForm } from '../LoginForm'
import { CODE_HELP, CODE_LABEL, LOGIN_SUBTITLE, NEW_CODE, PHONE_LABEL, REQUEST_REPLY_AFTER, REQUEST_REPLY_BEFORE, SEND_CODE, LOGIN, VERIFY_FAILED } from '../copy'

const ID = '11111111-1111-4111-8111-111111111111'
type Ok<T> = { ok: true; data: T }
type No = { ok: false; error: string }

/** Focus first, as a tap would: Chrome drops a disabled button's focus to <body>, jsdom keeps it (CONTEXT §Tests). */
async function press(name: string) {
  const button = screen.getByRole('button', { name })
  button.focus()
  await act(async () => { fireEvent.click(button) })
}

function setup(request: Ok<{ challengeId: string }> | No, verify: Ok<void> | No = { ok: false, error: VERIFY_FAILED }) {
  const requestCode = vi.fn(async () => request)
  const verifyCode = vi.fn(async () => verify)
  render(<LoginForm requestCode={requestCode} verifyCode={verifyCode} />)
  return { requestCode, verifyCode }
}

describe('LoginForm', () => {
  it('sends the grouped number, shows the one reply and puts focus on the code', async () => {
    const { requestCode } = setup({ ok: true, data: { challengeId: ID } })
    expect(screen.getByText(LOGIN_SUBTITLE)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(PHONE_LABEL), { target: { value: '09120000001' } })
    await press(SEND_CODE)
    expect(requestCode).toHaveBeenCalledWith({ phone: '912 000 0001' })
    expect(screen.getByText(CODE_HELP)).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByLabelText(CODE_LABEL))
  })

  // Iliya, 2026-10-09: the code step names the number, so a staff member whose code never came
  // sees a mistyped one. It echoes her own input and reads the same for every number.
  it('names the number the code went to, in Latin digits inside an ltr span', async () => {
    setup({ ok: true, data: { challengeId: ID } })
    fireEvent.change(screen.getByLabelText(PHONE_LABEL), { target: { value: '\u06f0\u06f9\u06f1\u06f2\u06f0\u06f0\u06f0\u06f0\u06f0\u06f0\u06f1' } })
    await press(SEND_CODE)
    const reply = screen.getByRole('status')
    expect(reply).toHaveTextContent(`${REQUEST_REPLY_BEFORE} +98 912 000 0001 ${REQUEST_REPLY_AFTER}`)
    expect(within(reply).getByText('+98 912 000 0001')).toHaveAttribute('dir', 'ltr')
  })

  it('keeps the number step on a refusal, says why, and puts focus back on the number', async () => {
    setup({ ok: false, error: 'شماره موبایل معتبر نیست' })
    await press(SEND_CODE)
    expect(screen.getByRole('alert')).toHaveTextContent('شماره موبایل معتبر نیست')
    expect(document.activeElement).toBe(screen.getByLabelText(PHONE_LABEL))
  })

  it('says the one failure line on a wrong code, in place of the help line, and puts focus on the code', async () => {
    const { verifyCode } = setup({ ok: true, data: { challengeId: ID } })
    await press(SEND_CODE)
    fireEvent.change(screen.getByLabelText(CODE_LABEL), { target: { value: '123456' } })
    await press(LOGIN)
    expect(verifyCode).toHaveBeenCalledWith({ challengeId: ID, code: '123456' })
    expect(screen.getByRole('alert')).toHaveTextContent(VERIFY_FAILED)
    expect(screen.queryByText(CODE_HELP)).toBeNull()
    expect(document.activeElement).toBe(screen.getByLabelText(CODE_LABEL))
  })

  it('goes back to the number with «درخواست کد جدید»', async () => {
    setup({ ok: true, data: { challengeId: ID } })
    await press(SEND_CODE)
    await press(NEW_CODE)
    expect(screen.queryByLabelText(CODE_LABEL)).toBeNull()
    expect(document.activeElement).toBe(screen.getByLabelText(PHONE_LABEL))
  })

  // 4b review I1: an action call rejects on the client when the transport fails (no network, a
  // CDN's 502, an action id a redeploy no longer knows), and the login used to stay disabled, silent.
  it('says the generic line, frees the button and puts focus on the number when the request rejects on the wire', async () => {
    const requestCode = vi.fn(async (): Promise<Ok<{ challengeId: string }>> => { throw new TypeError('Failed to fetch') })
    render(<LoginForm requestCode={requestCode} verifyCode={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(PHONE_LABEL), { target: { value: '09120000001' } })
    await press(SEND_CODE)
    expect(screen.getByRole('alert')).toHaveTextContent(UNEXPECTED_MESSAGE)
    expect(screen.getByRole('button', { name: SEND_CODE })).toBeEnabled()
    expect(document.activeElement).toBe(screen.getByLabelText(PHONE_LABEL))
  })

  it('says the generic line, frees the button and puts focus on the code when the verify rejects on the wire', async () => {
    const requestCode = vi.fn(async () => ({ ok: true as const, data: { challengeId: ID } }))
    const verifyCode = vi.fn(async (): Promise<Ok<void>> => { throw new Error('Server Action not found') })
    render(<LoginForm requestCode={requestCode} verifyCode={verifyCode} />)
    await press(SEND_CODE)
    fireEvent.change(screen.getByLabelText(CODE_LABEL), { target: { value: '123456' } })
    await press(LOGIN)
    expect(screen.getByRole('alert')).toHaveTextContent(UNEXPECTED_MESSAGE)
    expect(screen.getByRole('button', { name: LOGIN })).toBeEnabled()
    expect(document.activeElement).toBe(screen.getByLabelText(CODE_LABEL))
  })

  // A right code redirects, and Next rejects the action's promise with that redirect while it
  // navigates to the panel: no line may flash, and nothing may surface as an unhandled rejection.
  it('says nothing and keeps the button busy when the verify redirects to the panel', async () => {
    const signal = (() => { try { redirect('/admin/services') } catch (e) { return e } })()
    const requestCode = vi.fn(async () => ({ ok: true as const, data: { challengeId: ID } }))
    const verifyCode = vi.fn(async (): Promise<Ok<void>> => { throw signal })
    render(<LoginForm requestCode={requestCode} verifyCode={verifyCode} />)
    await press(SEND_CODE)
    fireEvent.change(screen.getByLabelText(CODE_LABEL), { target: { value: '123456' } })
    await press(LOGIN)
    expect(signal).toHaveProperty('digest', expect.stringMatching(/^NEXT_REDIRECT;/))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: LOGIN })).toBeDisabled()
  })
})
