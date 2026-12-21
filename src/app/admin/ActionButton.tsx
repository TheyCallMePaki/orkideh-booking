'use client'

import { useState, useTransition } from 'react'
import type { ActionState } from '@/lib/admin-forms'

/**
 * A one-click row action — «حذف», «آرشیو» — that shows the action's returned
 * error inline instead of throwing it at the route's error boundary (where a
 * production build would redact it to a digest; see `AdminForm`).
 *
 * Calls the action directly inside a transition rather than through a bound
 * `<form action>`: the action takes the id as its one argument and returns
 * `ActionState`, so there is no form state to hold.
 */
export function ActionButton({
  action,
  id,
  label,
  pendingLabel,
  className,
}: {
  action: (id: string) => Promise<ActionState>
  id: string
  label: string
  pendingLabel?: string
  className?: string
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run() {
    startTransition(async () => {
      const result = await action(id)
      setError(result.error ?? null)
    })
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <button
        type="button"
        onClick={run}
        disabled={isPending}
        className={
          className ??
          'self-start text-sm text-danger outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60'
        }
      >
        {isPending ? (pendingLabel ?? label) : label}
      </button>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
