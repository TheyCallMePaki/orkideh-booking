'use client'

import { useState, useTransition } from 'react'
import type { ActionState } from '@/lib/admin-forms'

/**
 * A row action that asks first — «مطمئنی؟» with «بله» / «نه» shown inline —
 * before running an irreversible-feeling action like archiving. No
 * `window.confirm`: a native dialog cannot be styled, reads oddly to a
 * screen reader on an RTL page, and is easy to dismiss without reading.
 *
 * Same shape as `ActionButton` otherwise: calls the action directly inside a
 * transition and renders the returned error the same way, `role="alert"`
 * under the button.
 */
export function ConfirmButton({
  action,
  id,
  label,
  confirmLabel,
  pendingLabel,
  className,
}: {
  action: (id: string) => Promise<ActionState>
  id: string
  label: string
  /** Shown on the «بله» button once confirming — defaults to «بله». */
  confirmLabel?: string
  pendingLabel?: string
  className?: string
}) {
  const [confirming, setConfirming] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run() {
    startTransition(async () => {
      const result = await action(id)
      setError(result.error ?? null)
      setConfirming(false)
    })
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      {confirming ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="text-soft">مطمئنی؟</span>
          <button
            type="button"
            onClick={run}
            disabled={isPending}
            className="self-start text-danger outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
          >
            {isPending ? (pendingLabel ?? label) : (confirmLabel ?? 'بله')}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={isPending}
            className="self-start text-soft outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
          >
            نه
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={
            className ??
            'self-start text-sm text-danger outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent'
          }
        >
          {label}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
