'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Result } from '@/lib/public-actions'
import { settle } from '@/lib/settle'
import { Mark } from '@/app/(site)/Mark'
import { Alert, ChevronNext } from '@/app/(site)/nobat/icons'
import { OtpInput } from '@/app/(site)/nobat/OtpInput'
import { echoPhone, editPhone } from '@/app/(site)/nobat/phone-group'
import { S } from './styles'
import {
  CODE_HELP, CODE_LABEL, LOGIN, LOGIN_SUBTITLE, LOGIN_TITLE, NEW_CODE, PHONE_LABEL, REQUEST_REPLY_AFTER, REQUEST_REPLY_BEFORE, SEND_CODE,
} from './copy'

type Props = {
  requestCode: (input: { phone: string }) => Promise<Result<{ challengeId: string }>>
  verifyCode: (input: { challengeId: string; code: string }) => Promise<Result<void>>
}

/**
 * The panel's login (spec 4b §2; docs/admin-comps.html l1b–l3b): the booking flow's phone field
 * (+98 drawn, grouped 3·3·4 as it is typed), then the six code cells over one input. Every request
 * answers with the same line whether or not the number is on the staff list; every failed code
 * with one line, which takes the help line's place. After every outcome focus goes where the next
 * action is, because Chrome drops a disabled button's focus to <body>; a call that rejects on the
 * wire is an outcome too (settle). Success never returns here: the action redirects to /admin/services.
 */
export function LoginForm({ requestCode, verifyCode }: Props) {
  const [phone, setPhone] = useState('')
  const [challengeId, setChallengeId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const phoneRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const focusNext = useRef<'phone' | 'code' | null>(null)

  useEffect(() => {
    const target = focusNext.current
    if (!target) return
    focusNext.current = null
    ;(target === 'phone' ? phoneRef : codeRef).current?.focus()
  })

  async function onRequest(e: FormEvent) {
    e.preventDefault()
    setPending(true)
    const r = await settle(() => requestCode({ phone }))
    setPending(false)
    if (r.ok) {
      setChallengeId(r.data.challengeId)
      setCode('')
      setError(null)
      focusNext.current = 'code'
    } else {
      setError(r.error)
      focusNext.current = 'phone'
    }
  }

  async function onVerify(e: FormEvent) {
    e.preventDefault()
    if (!challengeId) return
    setPending(true)
    let r: Result<void>
    try {
      r = await settle(() => verifyCode({ challengeId, code }))
    } catch {
      // settle lets only Next's own signals through: the code was right and Next is already
      // navigating to the panel, so the button stays busy and nothing surfaces as unhandled.
      return
    }
    setPending(false)
    if (!r.ok) {
      setError(r.error)
      focusNext.current = 'code'
    }
  }

  function newCode() {
    setChallengeId(null)
    setCode('')
    setError(null)
    focusNext.current = 'phone'
  }

  const alert = error ? (
    <p id="admin-error" role="alert" className={S.error}>
      <span className={S.errorIcon}><Alert /></span>
      <span className="min-w-0">{error}</span>
    </p>
  ) : null

  return (
    <div className={S.page}>
      <header className={S.strip}>
        <div className={S.stripInner}><Mark size={20} />ارکیده</div>
      </header>
      <main className={S.body}>
        <h1 className={S.title}>{LOGIN_TITLE}</h1>
        <p className={S.sub}>{LOGIN_SUBTITLE}</p>
        {!challengeId ? (
          // noValidate: an empty field is refused by the server's formal line, never the browser's bubble.
          <form onSubmit={onRequest} noValidate className={S.form}>
            <label htmlFor="admin-phone" className={S.label}>{PHONE_LABEL}</label>
            <div dir="ltr" className={S.phoneWrap}>
              <span aria-hidden="true" className={S.prefix}>+98</span>
              <input
                id="admin-phone"
                ref={phoneRef}
                className={S.phone}
                type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="9** *** ****" maxLength={30}
                value={phone}
                onChange={(e) => {
                  // As in the booking flow: the DOM value is set here with the caret, so React's
                  // re-render finds nothing to change and leaves the caret where the person typed.
                  const input = e.target
                  const forward = (e.nativeEvent as InputEvent).inputType === 'deleteContentForward'
                  const next = editPhone(phone, input.value, input.selectionStart ?? input.value.length, forward)
                  if (next.value !== input.value) {
                    input.value = next.value
                    input.setSelectionRange(next.caret, next.caret)
                  }
                  setPhone(next.value)
                }}
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'admin-error' : undefined}
              />
            </div>
            {alert}
            <button type="submit" disabled={pending} className={S.primary}>{SEND_CODE}<ChevronNext /></button>
          </form>
        ) : (
          <form onSubmit={onVerify} noValidate className={S.form}>
            <p role="status" className={S.reply}>
              {REQUEST_REPLY_BEFORE} <span dir="ltr" className={S.replyNumber}>{echoPhone(phone)}</span> {REQUEST_REPLY_AFTER}
            </p>
            <label htmlFor="admin-code" className={S.label}>{CODE_LABEL}</label>
            <div className={S.code}>
              <OtpInput id="admin-code" ref={codeRef} value={code} onChange={setCode} invalid={error !== null} />
            </div>
            {alert ?? <p className={S.hint}>{CODE_HELP}</p>}
            <button type="submit" disabled={pending} className={S.primary}>{LOGIN}<ChevronNext /></button>
            <button type="button" onClick={newCode} className={S.link}>{NEW_CODE}</button>
          </form>
        )}
      </main>
    </div>
  )
}
